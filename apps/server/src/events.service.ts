import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { NewEvent, type OfficeEvent } from '@office/contracts';
import { Observable, Subject, filter } from 'rxjs';
import { Db } from './db.js';

const PAGE = 500;

@Injectable()
export class EventsService {
  private readonly live = new Subject<OfficeEvent>();

  constructor(@Inject(Db) private readonly db: Db) {}

  /** Grava o evento e a etapa na mesma transação e só depois avisa quem está ouvindo. */
  async append(projectId: string, input: NewEvent): Promise<OfficeEvent> {
    const event = NewEvent.parse(input);
    const row = await this.db.$transaction(async (tx) => {
      // Trava o projeto: sem isso, um seq menor poderia aparecer depois de um maior e se perder na reconexão.
      const locked = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Project" WHERE id = ${projectId}::uuid FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Projeto não encontrado');
      if (event.stage) await tx.project.update({ where: { id: projectId }, data: { stage: event.stage } });
      return tx.event.create({ data: { projectId, payload: event } });
    });
    const saved = toOfficeEvent(row);
    this.live.next(saved);
    return saved;
  }

  /**
   * Entrega o que já foi gravado depois de `after` e continua ao vivo.
   * O aviso só diz "tem novidade": a ordem vem sempre do banco, porque avisos podem chegar trocados.
   */
  stream(projectId: string, after: number): Observable<OfficeEvent> {
    return new Observable((out) => {
      let last = after;
      let reading = false;
      let again = false;

      const drain = async () => {
        again = true;
        if (reading) return;
        reading = true;
        try {
          while (again && !out.closed) {
            again = false;
            const rows = await this.db.event.findMany({
              where: { projectId, seq: { gt: BigInt(last) } },
              orderBy: { seq: 'asc' },
              take: PAGE,
            });
            for (const row of rows) {
              const event = toOfficeEvent(row);
              last = event.seq;
              out.next(event);
            }
            if (rows.length === PAGE) again = true;
          }
        } catch (err) {
          out.error(err);
        } finally {
          reading = false;
        }
      };

      const sub = this.live.pipe(filter((e) => e.projectId === projectId)).subscribe(() => void drain());
      void drain();
      return () => sub.unsubscribe();
    });
  }
}

function toOfficeEvent(row: { seq: bigint; projectId: string; at: Date; payload: unknown }): OfficeEvent {
  return { seq: Number(row.seq), projectId: row.projectId, at: row.at.toISOString(), event: NewEvent.parse(row.payload) };
}
