import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { config } from './config.js';
import { EventsService } from './events.service.js';
import { recording } from './recording.js';

/** Fase 0: toca uma gravação no lugar dos agentes. Sai quando o orquestrador (T04) entrar. */
@Injectable()
export class ReplayService implements OnModuleDestroy {
  private readonly running = new Map<string, AbortController>();
  private readonly log = new Logger(ReplayService.name);

  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  /** Devolve false se este projeto já está tocando. */
  start(projectId: string): boolean {
    if (this.running.has(projectId)) return false;
    const stop = new AbortController();
    this.running.set(projectId, stop);
    void this.play(projectId, stop.signal)
      .catch((err) => stop.signal.aborted || this.log.error(err))
      .finally(() => this.running.delete(projectId));
    return true;
  }

  private async play(projectId: string, signal: AbortSignal) {
    for (const [seconds, event] of recording) {
      await sleep((seconds * 1000) / config.replaySpeed, undefined, { signal });
      await this.events.append(projectId, event);
    }
  }

  onModuleDestroy() {
    this.running.forEach((c) => c.abort());
  }
}
