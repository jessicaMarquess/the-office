import type { IncomingMessage } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { config } from './config.js';
import { Db } from './db.js';
import { EventsService } from './events.service.js';
import { ExecutorService } from './orchestrator/executor.service.js';
import { OrchestratorService } from './orchestrator/orchestrator.service.js';
import { ApprovalsController, ProjectsController, ReposController } from './projects.controller.js';
import { ClaudeRunner } from './runners/claude.runner.js';
import { DeliveryRunner } from './runners/delivery.runner.js';
import { FakeRunner } from './runners/fake.runner.js';
import { RUNNERS, type Runners } from './runners/runner.js';
import { TestRunner } from './runners/test.runner.js';

const fake = new FakeRunner();
const claude = new ClaudeRunner();
const allFake = { plano: fake, design: fake, codigo: fake, testes: fake, revisao: fake, entrega: fake };
const runners: Runners = { fake: allFake, claude: { plano: claude, design: claude, codigo: claude, testes: new TestRunner(), revisao: claude, entrega: new DeliveryRunner() } };

@Module({
  controllers: [ProjectsController, ApprovalsController, ReposController],
  providers: [Db, EventsService, OrchestratorService, ExecutorService, { provide: RUNNERS, useValue: runners }],
})
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bodyParser: false,
  logger: ['error', 'warn', 'log'],
  forceCloseConnections: true, // o SSE fica aberto e seguraria o desligamento
});
app.enableCors({ origin: config.webOrigins });
// Cinco imagens de 5 MiB em base64, mais o envelope JSON.
app.useBodyParser('json', {
  limit: '34mb',
  type: (req: IncomingMessage) => req.method === 'POST' && /^\/projects\/?(?:\?|$)/.test(req.url ?? '') &&
    /^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''),
});
app.useBodyParser('json');
app.enableShutdownHooks();
await app.listen(config.port, '127.0.0.1');
