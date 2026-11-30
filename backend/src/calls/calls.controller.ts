import { AccessGuard } from '../auth/access.guard';
import type { AuthRequest } from '../auth/access.guard';
import {
  BadRequestException, Body, Controller, Get, Headers, Param,
  ParseIntPipe, Post, UnauthorizedException, UploadedFile,
  UseInterceptors, UseGuards, Req, Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { unlink } from 'node:fs/promises';
import { audioExtension, MAX_AUDIO_BYTES, validateAudio, validateUploadFields } from '../security/audio-validation';
import { secretMatches } from '../security/protection';
import { validateCallback, failureMessage } from '../security/callback-validation';
import { AnalysesService } from '../analyses/analyses.service';
import { CallsService } from './calls.service';
import type { ResultPayload } from './calls.service';

@Controller('calls')
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly config: ConfigService,
    private readonly analyses: AnalysesService,
  ) {}

  private checkSecret(secret?: string) {
    if (!secretMatches(this.config.get<string>('WEBHOOK_SECRET'), secret)) {
      throw new UnauthorizedException('Sai webhook secret');
    }
  }

  // Frontend upload audio. flows: summary, quality, complaint, lead
  @Post()
  @UseGuards(AccessGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          mkdirSync('uploads', { recursive: true });
          cb(null, 'uploads');
        },
        filename: (_req, file, cb) => {
          try { cb(null, `${Date.now()}-${randomBytes(4).toString('hex')}${audioExtension(file.originalname)}`); }
          catch (e) { cb(e as Error, ''); }
        },
      }),
      limits: { fileSize: MAX_AUDIO_BYTES + 1, files: 1, fields: 8, fieldSize: 4096, parts: 9 },
    }),
  )
  async upload(
    @Req() req: AuthRequest,
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: { customerName?: string; phone?: string; flows?: string | string[] },
  ) {
    if (!file) throw new BadRequestException('Thiếu file audio (field "file")');

    let fields: ReturnType<typeof validateUploadFields>;
    try { await validateAudio(file); fields = validateUploadFields(body); }
    catch (e) { await unlink(file.path).catch(() => undefined); throw e; }
    const flows = fields.flows;

    const call = await this.calls.createAndDispatch(
      file,
      fields,
      req.actor,
      flows.includes('summary'),
    );
    await this.analyses.dispatch(call, flows);
    return call;
  }

  @Get()
  @UseGuards(AccessGuard)
  findAll(@Req() req: AuthRequest) {
    return this.calls.findAll(req.actor);
  }

  @Get('directory')
  @UseGuards(AccessGuard)
  directory(@Req() req: AuthRequest, @Query('q') q?: string, @Query('status') status?: string, @Query('page') page?: string) {
    if (q !== undefined && (typeof q !== 'string' || q.length > 100)) throw new BadRequestException('Từ khóa không hợp lệ.');
    if (status !== undefined && !['', 'DONE', 'FAILED', 'PROCESSING'].includes(status)) throw new BadRequestException('Trạng thái không hợp lệ.');
    const n = page === undefined ? 1 : Number(page);
    if (!Number.isSafeInteger(n) || n < 1 || n > 100000) throw new BadRequestException('Trang không hợp lệ.');
    return this.calls.directory(req.actor, q?.trim() ?? '', status ?? '', n);
  }

  @Get(':id')
  @UseGuards(AccessGuard)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: AuthRequest) {
    return this.calls.findOne(id, req.actor);
  }

  @Post(':id/retry/:flow')
  @UseGuards(AccessGuard)
  retry(@Param('id', ParseIntPipe) id: number, @Param('flow') flow: string, @Req() req: AuthRequest) {
    return flow === 'summary' ? this.calls.retrySummary(id, req.actor) : this.analyses.retry(id, flow, req.actor);
  }

  // n8n gọi về khi xử lý xong (luồng Summary)
  @Post(':id/result')
  result(
    @Param('id', ParseIntPipe) id: number,
    @Headers('x-webhook-secret') secret: string,
    @Body() body: ResultPayload,
    @Query('attempt') attempt?: string,
  ) {
    this.checkSecret(secret);
    return this.calls.saveResult(id, validateCallback('summary', body) as ResultPayload, attempt);
  }

  // n8n gọi về khi xử lý lỗi (luồng Summary)
  @Post(':id/fail')
  fail(
    @Param('id', ParseIntPipe) id: number,
    @Headers('x-webhook-secret') secret: string,
    @Body() body: { error?: string },
    @Query('attempt') attempt?: string,
  ) {
    this.checkSecret(secret);
    return this.calls.markFailed(id, failureMessage(body), attempt);
  }
}