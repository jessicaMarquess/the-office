import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { config } from './config.js';
import { Db } from './db.js';
import { EventsService } from './events.service.js';
import { ProjectsController } from './projects.controller.js';
import { ReplayService } from './replay.service.js';

@Module({ controllers: [ProjectsController], providers: [Db, EventsService, ReplayService] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
app.enableCors({ origin: config.webOrigins });
app.enableShutdownHooks();
await app.listen(config.port, '127.0.0.1');
