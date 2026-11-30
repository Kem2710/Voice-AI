import { AuthModule } from '../auth/auth.module';
import { AudioController } from './audio.controller';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalysesModule } from '../analyses/analyses.module';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';
import { ActionItem, Call, Summary, SummaryRun, Transcript } from './entities';

@Module({
  imports: [
    TypeOrmModule.forFeature([Call, Transcript, Summary, ActionItem, SummaryRun]),
    AnalysesModule, AuthModule,
  ],
  controllers: [CallsController, AudioController],
  providers: [CallsService],
})
export class CallsModule {}