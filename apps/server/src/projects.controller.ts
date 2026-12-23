import {
  BadRequestException, Body, Controller, Get, Headers, HttpCode, Inject, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Sse,
  type ArgumentMetadata, type MessageEvent,
} from '@nestjs/common';
import { CreateProject, type Project } from '@office/contracts';
import { type Observable, interval, map, merge } from 'rxjs';
import { config } from './config.js';
import { Db } from './db.js';
import { EventsService } from './events.service.js';
import { ReplayService } from './replay.service.js';

type Row = { id: string; prompt: string; stage: string; createdAt: Date };
const toProject = (p: Row): Project => ({
  id: p.id, prompt: p.prompt, stage: p.stage as Project['stage'], createdAt: p.createdAt.toISOString(),
});

/** Os eventos saem do banco com o id em minúsculas; a URL precisa bater com eles. */
@Injectable()
class ProjectIdPipe extends ParseUUIDPipe {
  override async transform(value: string, meta: ArgumentMetadata) {
    await super.transform(value, meta);
    return value.toLowerCase();
  }
}

@Controller('projects')
export class ProjectsController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(EventsService) private readonly events: EventsService,
    @Inject(ReplayService) private readonly replay: ReplayService,
  ) {}

  @Post()
  async create(@Body() body: unknown, @Headers('idempotency-key') key?: string): Promise<Project> {
    const input = CreateProject.safeParse(body);
    if (!input.success) throw new BadRequestException(input.error.issues.map((i) => i.message));
    if (key !== undefined && !key.trim()) throw new BadRequestException('Idempotency-Key vazia');
    const data = { prompt: input.data.prompt, idempotencyKey: key ?? null };
    if (!key) return toProject(await this.db.project.create({ data }));
    // ON CONFLICT DO NOTHING: dois cliques simultâneos caem no mesmo projeto.
    await this.db.project.createMany({ data: [data], skipDuplicates: true });
    return toProject(await this.db.project.findUniqueOrThrow({ where: { idempotencyKey: key } }));
  }

  @Get(':id')
  async get(@Param('id', ProjectIdPipe) id: string): Promise<Project> {
    const p = await this.db.project.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Projeto não encontrado');
    return toProject(p);
  }

  @Post(':id/replay')
  @HttpCode(202)
  async start(@Param('id', ProjectIdPipe) id: string) {
    await this.get(id);
    return { started: this.replay.start(id) };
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
