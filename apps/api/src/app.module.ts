import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DiagramsController } from './diagrams/diagrams.controller.js';
import { DiagramsService } from './diagrams/diagrams.service.js';
import { HealthController } from './health.controller.js';
import { PrismaService } from './prisma.service.js';

@Module({
  // Counted per client address and per route, in memory (one API instance).
  imports: [ThrottlerModule.forRoot([{ limit: 120, ttl: 60_000 }])],
  controllers: [HealthController, DiagramsController],
  providers: [PrismaService, DiagramsService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
