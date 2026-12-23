import { Inject, Injectable } from '@nestjs/common';
import { type NewEvent, type Notice, OfficeEvent } from '@office/contracts';
import { Observable, Subject, filter } from 'rxjs';
import { Db } from './db.js';
import type { Prisma } from './generated/client.js';

const PAGE = 500;

@Injectable()
export class EventsService {
  private readonly live = new Subject<{ projectId: string }>();

  constructor(@Inject(Db) private readonly db: Db) {}

  /**
   * Grava o evento e, se vier, a etapa e a situação do projeto, dentro da transação de quem chamou.
   * Quem chama precisa ter travado o projeto (lockProject) e avisar com `notify` depois do commit.
   */
  async write(tx: Prisma.TransactionClient, projectId: string, input: NewEvent | Notice): Promise<void> {
    const event = OfficeEvent.shape.event.parse(input);
    if (!('notice' in event) && (event.stage || event.status))
      await tx.project.update({ where: { id: projectId }, data: { stage: event.stage, status: event.status } });
    await tx.event.create({ data: { projectId, payload: event } });
  }

  /** Diz a quem está ouvindo que há novidade no banco. */
  notify(projectId: string): void {
    this.live.next({ projectId });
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
  return { seq: Number(row.seq), projectId: row.projectId, at: row.at.toISOString(), event: OfficeEvent.shape.event.parse(row.payload) };
}
