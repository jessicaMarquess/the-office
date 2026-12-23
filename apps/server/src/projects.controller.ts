import {
  BadRequestException, Body, Controller, Get, Headers, HttpCode, Inject, Injectable, Param, ParseUUIDPipe, Post, Sse,
  type ArgumentMetadata, type MessageEvent,
} from '@nestjs/common';
import { CreateProject, Decision, type Project } from '@office/contracts';
import type { ZodType } from 'zod';
import { type Observable, interval, map, merge } from 'rxjs';
import { config } from './config.js';
import { EventsService } from './events.service.js';
import { OrchestratorService } from './orchestrator/orchestrator.service.js';
import { listRepos } from './workspace.js';

/** Os eventos saem do banco com o id em minúsculas; a URL precisa bater com eles. */
@Injectable()
class ProjectIdPipe extends ParseUUIDPipe {
  override async transform(value: string, meta: ArgumentMetadata) {
    await super.transform(value, meta);
    return value.toLowerCase();
  }
}

function read<T>(schema: ZodType<T>, body: unknown): T {
  const input = schema.safeParse(body);
  if (!input.success) throw new BadRequestException(input.error.issues.map((i) => i.message));
  return input.data;
}

@Controller('approvals')
export class ApprovalsController {
  constructor(@Inject(OrchestratorService) private readonly orchestrator: OrchestratorService) {}

  @Post(':id/decision')
  @HttpCode(200)
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown): Promise<Project> {
    return this.orchestrator.decide(id, read(Decision, body));
  }
}

@Controller('projects')
export class ProjectsController {
  constructor(
    @Inject(EventsService) private readonly events: EventsService,
    @Inject(OrchestratorService) private readonly orchestrator: OrchestratorService,
  ) {}

  @Post()
  create(@Body() body: unknown, @Headers('idempotency-key') key?: string): Promise<Project> {
    if (key !== undefined && !key.trim()) throw new BadRequestException('Idempotency-Key vazia');
    return this.orchestrator.create(read(CreateProject, body), key);
  }

  @Get(':id')
  get(@Param('id', ProjectIdPipe) id: string): Promise<Project> {
    return this.orchestrator.get(id);
  }

  @Post(':id/pause')
  @HttpCode(200)
  pause(@Param('id', ProjectIdPipe) id: string): Promise<Project> {
    return this.orchestrator.setPaused(id, true);
  }

  @Post(':id/resume')
  @HttpCode(200)
  resume(@Param('id', ProjectIdPipe) id: string): Promise<Project> {
    return this.orchestrator.setPaused(id, false);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ProjectIdPipe) id: string): Promise<Project> {
    return this.orchestrator.cancel(id);
  }

  @Sse(':id/events')
  async stream(@Param('id', ProjectIdPipe) id: string, @Headers('last-event-id') last?: string): Promise<Observable<MessageEvent>> {
    await this.get(id);
    const after = /^\d{1,15}$/.test(last ?? '') ? Number(last) : 0;
    // O ping é só comentário: com type ou data, o Nest inventaria um id e estragaria a retomada.
    return merge(
      this.events.stream(id, after).pipe(map((e): MessageEvent => ({ id: String(e.seq), type: 'office', data: e }))),
      interval(config.pingMs).pipe(map((): MessageEvent => ({ comment: 'ping' }))),
    );
  }
}

@Controller('repos')
export class ReposController {
  /** Projetos que já existem. Sem IA de verdade não há o que fazer neles. */
  @Get()
  list(): Promise<string[]> | string[] {
    return config.engine === 'claude' ? listRepos() : [];
  }
}
