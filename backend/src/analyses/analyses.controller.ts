import { AccessGuard } from '../auth/access.guard';
import type { AuthRequest } from '../auth/access.guard';
import {
  Body, Controller, Get, Headers, Param, ParseIntPipe, Patch, Post,
  Query, UnauthorizedException, UseGuards, Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { secretMatches } from '../security/protection';
import { failureMessage } from '../security/callback-validation';
import { AnalysesService } from './analyses.service';

@Controller()
export class AnalysesController {
  constructor(
    private readonly svc: AnalysesService,
    private readonly config: ConfigService,
  ) {}

  private check(secret?: string) {
    if (!secretMatches(this.config.get<string>('WEBHOOK_SECRET'), secret)) {
      throw new UnauthorizedException('Sai webhook secret');
    }
  }

  @Get('analyses')
  @UseGuards(AccessGuard)
  list(@Req() req: AuthRequest, @Query('callId') callId?: string) {
    return this.svc.list(req.actor, callId ? Number(callId) : undefined);
  }

  @Post('analyses/:id/result')
  result(
    @Param('id', ParseIntPipe) id: number,
    @Headers('x-webhook-secret') secret: string,
    @Body() body: Record<string, any>,
  ) {
    this.check(secret);
    return this.svc.saveResult(id, body);
  }

  @Post('analyses/:id/fail')
  fail(
    @Param('id', ParseIntPipe) id: number,
    @Headers('x-webhook-secret') secret: string,
    @Body() body: { error?: string },
  ) {
    this.check(secret);
    return this.svc.markFailed(id, failureMessage(body));
  }

  @Get('tickets')
  @UseGuards(AccessGuard)
  tickets(@Req() req: AuthRequest) {
    return this.svc.listTickets(req.actor);
  }

  @Patch('tickets/:id')
  @UseGuards(AccessGuard)
  updateTicket(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status?: string; escalated?: boolean },
  ) {
    return this.svc.updateTicket(id, body, req.actor);
  }

  @Get('leads')
  @UseGuards(AccessGuard)
  leads(@Req() req: AuthRequest) {
    return this.svc.listLeads(req.actor);
  }

  @Get('stats')
  @UseGuards(AccessGuard)
  stats(@Req() req: AuthRequest) {
    return this.svc.stats(req.actor);
  }
}