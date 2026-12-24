import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown, type OnModuleDestroy } from '@nestjs/common';
import type { AgentId, RunKind } from '@office/contracts';
import type { Subscription } from 'rxjs';
import { config } from '../config.js';
import { Db } from '../db.js';
import type { Run } from '../generated/client.js';
import { NeedsHelp } from '../runners/errors.js';
import { RUNNERS, type RunInput, type Runners } from '../runners/runner.js';
import { OrchestratorService } from './orchestrator.service.js';

/** Tira execuções da fila e roda. Não decide nada: isso é com o orquestrador. */
@Injectable()
export class ExecutorService implements OnApplicationBootstrap, OnModuleDestroy, OnApplicationShutdown {
  private readonly log = new Logger(ExecutorService.name);
  private readonly running = new Map<string, { projectId: string; stop: AbortController; done: Promise<void> }>();
  private readonly subs: Subscription[] = [];
  private timer?: NodeJS.Timeout;
  private busy = false;
  private again = false;
  private closing = false;

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(OrchestratorService) private readonly orchestrator: OrchestratorService,
    @Inject(RUNNERS) private readonly runners: Runners,
  ) {}

  async onApplicationBootstrap() {
    for (const runner of new Set(Object.values(this.runners).flatMap((r) => Object.values(r))))
      await runner.start?.().catch((err) => this.log.warn(err));
    this.subs.push(
      this.orchestrator.wake.subscribe(() => void this.pump()),
      this.orchestrator.cancelled.subscribe((id) => {
        for (const r of this.running.values()) if (r.projectId === id) r.stop.abort();
      }),
    );
    this.timer = setInterval(() => void this.pump(), config.pollMs);
    void this.pump();
  }

  private async pump(): Promise<void> {
    this.again = true;
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.again && !this.closing) {
        this.again = false;
        for (const run of await this.orchestrator.expired()) {
          // Ainda roda aqui: manda parar. Ela só volta para a fila depois de terminar, para não rodar em dobro.
          const local = this.running.get(run.id);
          if (local) local.stop.abort();
          else await this.orchestrator.reclaim(run);
        }
        while (this.running.size < config.maxRuns && !this.closing) {
          const next = await this.orchestrator.claim();
          if (!next) break;
          const stop = new AbortController();
          const done = this.execute(next.run, next.input, stop).finally(() => {
            this.running.delete(next.run.id);
            void this.pump();
          });
          this.running.set(next.run.id, { projectId: next.run.projectId, stop, done });
        }
      }
    } catch (err) {
      if (!this.closing) this.log.error(err);
    } finally {
      this.busy = false;
    }
  }

  private async execute(run: Run, input: RunInput, stop: AbortController): Promise<void> {
    const mine = { id: run.id, status: 'executando', attempt: run.attempt };
    const beat = setInterval(() => {
      this.db.run
        .updateMany({ where: mine, data: { heartbeatAt: new Date() } })
        .then(({ count }) => count || stop.abort())
        .catch((err) => this.log.warn(err));
    }, config.leaseMs / 4);
    stop.signal.addEventListener('abort', () => clearInterval(beat), { once: true });
    try {
      const output = await this.runners[input.engine][run.kind as RunKind].run(input, {
        signal: stop.signal,
        emit: async (event) => {
          if (!(await this.orchestrator.report(run, { ...event, agent: run.agent as AgentId }))) stop.abort();
          stop.signal.throwIfAborted();
        },
        saveSession: async (sessionId) => void (await this.db.run.updateMany({ where: mine, data: { sessionId } })),
        // Vale mesmo se a execução já foi cancelada: o dinheiro foi gasto.
        saveCost: async (usd) =>
          void (await this.db.run.updateMany({
            where: { id: run.id, attempt: run.attempt },
            data: { costMicros: { increment: Math.ceil(usd * 1e6) }, reservedMicros: 0 },
          })),
        reserve: async (usd) => void (await this.db.run.updateMany({ where: mine, data: { reservedMicros: Math.ceil(usd * 1e6) } })),
      });
      stop.signal.throwIfAborted();
      await this.orchestrator.finish(run, output);
    } catch (err) {
      if (stop.signal.aborted) return;
      this.log.warn(`${run.kind} de ${run.agent} falhou: ${String(err)}`);
      await this.orchestrator.fail(run, err instanceof Error ? err.message : String(err), !(err instanceof NeedsHelp)).catch((e) => this.log.error(e));
    } finally {
      clearInterval(beat);
    }
  }

  /** Ao desligar com calma, devolve o trabalho para a fila na hora, sem esperar o prazo do sinal. */
  async onModuleDestroy() {
    this.closing = true;
    clearInterval(this.timer);
    this.subs.forEach((s) => s.unsubscribe());
    const mine = [...this.running.entries()];
    mine.forEach(([, r]) => r.stop.abort());
    await Promise.allSettled(mine.map(([, r]) => r.done));
    await this.db.run.updateMany({ where: { id: { in: mine.map(([id]) => id) }, status: 'executando' }, data: { status: 'fila' } });
  }

  async onApplicationShutdown() {
    await this.db.$disconnect();
  }
}
