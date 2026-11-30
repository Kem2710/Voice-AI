import type { Actor } from '../auth/access.guard';
import { audioUrl } from './audio-access';
import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ActionItem, Call, Summary, SummaryRun, Transcript } from './entities';

export interface ResultPayload {
  transcript: string;
  language?: string;
  summary: string;
  sentiment?: 'positive' | 'neutral' | 'negative';
  keywords?: string[];
  action_items?: { task: string; owner?: string; due_date?: string }[];
}

@Injectable()
export class CallsService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private sweeping = false;
  private readonly logger = new Logger(CallsService.name);

  onModuleInit() {
    void this.expireStale();
    this.timer = setInterval(() => void this.expireStale(), 15000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async expireStale() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const error = 'Quá 10 phút chưa nhận được kết quả từ n8n. Có thể thử lại.';
      await this.dataSource.transaction(async m => {
        const rows: Call[] = await m.query(`WITH expired AS (
          UPDATE calls SET status='FAILED', error=$1
          WHERE status IN ('PENDING','PROCESSING') AND coalesce("summaryStartedAt", "createdAt") < now() - interval '10 minutes'
          RETURNING *) SELECT * FROM expired`, [error]);
        for (const c of rows) await this.recordSummary(m, c, new Date());
        await m.query(`UPDATE analyses SET status='FAILED', error=$1, "finishedAt"=now()
          WHERE status='PROCESSING' AND "createdAt" < now() - interval '10 minutes'`, [error]);
      });
    } catch { this.logger.warn('Không thể kiểm tra timeout AI'); }
    finally { this.sweeping = false; }
  }

  constructor(
    @InjectRepository(Call) private callRepo: Repository<Call>,
    @InjectRepository(Transcript) private trRepo: Repository<Transcript>,
    @InjectRepository(Summary) private sumRepo: Repository<Summary>,
    @InjectRepository(ActionItem) private itemRepo: Repository<ActionItem>,
    private dataSource: DataSource,
    private config: ConfigService,
  ) {}

  // Lưu record rồi gọi webhook n8n (luồng Summary)
  async createAndDispatch(
    file: Express.Multer.File,
    body: { customerName?: string; phone?: string },
    actor: Actor,
    runSummary = true,
  ) {
    const call = await this.dataSource.transaction(async m => {
      const c = await m.save(Call, m.create(Call, {
        ownerId: actor.id,
        customerName: body.customerName || null,
        phone: body.phone || null,
        audioFilename: file.filename,
        status: runSummary ? 'PROCESSING' : 'DONE',
        summaryAttempt: runSummary ? 1 : 0,
        summaryStartedAt: runSummary ? new Date() : null,
      }));
      if (runSummary) await this.recordSummary(m, c, null);
      return c;
    });

    if (runSummary) await this.dispatchSummary(call);
    return (await this.callRepo.findOneBy({ id: call.id }))!;
  }

  async retrySummary(id: number, actor: Actor) {
    const call = await this.dataSource.transaction(async m => {
      const c = await m.findOne(Call, { where: { id, ...(actor.role === 'ADMIN' ? {} : { ownerId: actor.id }) }, lock: { mode: 'pessimistic_write' } });
      if (!c) throw new NotFoundException('Không tìm thấy cuộc gọi.');
      if (c.status !== 'FAILED') throw new ConflictException('Chỉ thử lại luồng tóm tắt thất bại.');
      // Preserve the previous state when retrying a legacy call.
      const recorded = await m.findOneBy(SummaryRun, { callId: c.id, attempt: c.summaryAttempt });
      if (!recorded) await this.recordSummary(m, c, null);
      c.summaryAttempt += 1;
      c.summaryStartedAt = new Date();
      c.status = 'PROCESSING';
      c.error = null;
      const saved = await m.save(c);
      await this.recordSummary(m, saved, null);
      return saved;
    });
    await this.dispatchSummary(call);
    return { ok: true };
  }

  private async recordSummary(m: EntityManager, c: Call, finishedAt: Date | null) {
    await m.upsert(SummaryRun, {
      callId: c.id, attempt: c.summaryAttempt, status: c.status,
      startedAt: c.summaryStartedAt ?? null, finishedAt, error: c.error ?? null,
    }, ['callId', 'attempt']);
  }

  private async dispatchSummary(call: Call) {
    const base = this.config.get<string>('PUBLIC_BACKEND_URL');
    try {
      const res = await fetch(this.config.get<string>('N8N_WEBHOOK_URL')!, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(25000),
        headers: {
          'Content-Type': 'application/json',
          'x-webhook-secret': this.config.get<string>('WEBHOOK_SECRET')!,
        },
        body: JSON.stringify({
          callId: call.id,
          audioUrl: audioUrl(this.config, call.audioFilename),
          callbackUrl: `${base}/calls/${call.id}/result?attempt=${call.summaryAttempt}`,
          failUrl: `${base}/calls/${call.id}/fail?attempt=${call.summaryAttempt}`,
          customerName: call.customerName,
          phone: call.phone,
        }),
      });
      if (!res.ok) throw new Error(`n8n trả về HTTP ${res.status}`);
    } catch (e) {
      if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) return;
      await this.markFailed(call.id, 'Không nhận được xác nhận từ n8n. Kiểm tra webhook hoặc thử lại.', String(call.summaryAttempt));
    }
  }

  // n8n gọi ngược về để lưu kết quả
  async saveResult(id: number, p: ResultPayload, attempt?: string) {

    const sentiments = ['positive', 'neutral', 'negative'];
    const sentiment = sentiments.includes(p.sentiment ?? '')
      ? p.sentiment!
      : 'neutral';

    await this.dataSource.transaction(async (m) => {
      const call = await m.findOne(Call, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!call) throw new NotFoundException(`Không có cuộc gọi #${id}`);
      if (!['PENDING','PROCESSING'].includes(call.status) || String(call.summaryAttempt) !== (attempt ?? '0')) return;
      // xóa kết quả cũ để chạy lại không bị trùng
      await m.delete(Transcript, { callId: id });
      await m.delete(Summary, { callId: id });
      await m.delete(ActionItem, { callId: id });

      await m.save(Transcript, {
        callId: id,
        content: p.transcript ?? '',
        language: p.language ?? null,
      });
      await m.save(Summary, {
        callId: id,
        summary: p.summary ?? '',
        sentiment,
        keywords: Array.isArray(p.keywords) ? p.keywords : [],
      });
      for (const it of p.action_items ?? []) {
        const due = /^\d{4}-\d{2}-\d{2}$/.test(it.due_date ?? '')
          ? it.due_date!
          : null;
        await m.save(ActionItem, {
          callId: id,
          task: it.task,
          owner: it.owner ?? null,
          dueDate: due,
        });
      }
      await m.update(Call, id, { status: 'DONE', error: null });
      call.status = 'DONE'; call.error = null;
      await this.recordSummary(m, call, new Date());
    });
    return { ok: true };
  }

  async markFailed(id: number, error: string, attempt?: string) {
    await this.dataSource.transaction(async m => {
      const c = await m.findOne(Call, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!c || !['PENDING','PROCESSING'].includes(c.status) || String(c.summaryAttempt) !== (attempt ?? '0')) return;
      c.status = 'FAILED'; c.error = String(error).slice(0, 500);
      await m.update(Call, id, { status: c.status, error: c.error });
      await this.recordSummary(m, c, new Date());
    });
    return { ok: true };
  }

  // Only metadata and latest flow states; no audio filenames, transcript or result payloads.
  async directory(actor: Actor, q: string, status: string, page: number) {
    const pageSize = 15;
    const [result] = await this.dataSource.query(`
      WITH scoped AS (
        SELECT c.id, c."customerName", c.phone, c."createdAt", c.status, c."summaryAttempt",
          coalesce(a.flows, '[]'::jsonb) AS flows,
          CASE WHEN c.status IN ('PENDING','PROCESSING') OR a.processing THEN 'PROCESSING'
            WHEN c.status = 'FAILED' OR a.failed THEN 'FAILED' ELSE 'DONE' END AS "overallStatus"
        FROM calls c
        LEFT JOIN LATERAL (
          SELECT jsonb_agg(jsonb_build_object('flow', latest.flow, 'status', latest.status) ORDER BY latest.flow) AS flows,
            bool_or(latest.status = 'PROCESSING') AS processing,
            bool_or(latest.status = 'FAILED') AS failed
          FROM (SELECT DISTINCT ON (flow) flow, status FROM analyses
                WHERE "callId" = c.id ORDER BY flow, id DESC) latest
        ) a ON true
        WHERE ($1::boolean OR c."ownerId" = $2::uuid)
      ), filtered AS (
        SELECT * FROM scoped WHERE ($3 = '' OR strpos(lower(coalesce("customerName", '')), lower($3)) > 0
          OR strpos(coalesce(phone, ''), $3) > 0 OR id::text = ltrim($3, '#'))
          AND ($4 = '' OR "overallStatus" = $4)
      ), paged AS (
        SELECT * FROM filtered ORDER BY "createdAt" DESC, id DESC LIMIT $5 OFFSET $6
      ) SELECT (SELECT count(*)::int FROM filtered) AS total,
        EXISTS (SELECT 1 FROM scoped WHERE "overallStatus" = 'PROCESSING') AS active,
        coalesce((SELECT jsonb_agg(to_jsonb(paged) ORDER BY "createdAt" DESC, id DESC) FROM paged), '[]'::jsonb) AS rows
    `, [actor.role === 'ADMIN', actor.id, q, status, pageSize, (page - 1) * pageSize]);
    return { ...result, page, pageSize };
  }

  findAll(actor: Actor) {
    return this.callRepo.find({ where: actor.role === 'ADMIN' ? {} : { ownerId: actor.id }, order: { createdAt: 'DESC' } });
  }

  async canReadAudio(filename: string, actor: Actor) {
    return !!(await this.callRepo.findOneBy({ audioFilename: filename, ...(actor.role === 'ADMIN' ? {} : { ownerId: actor.id }) }));
  }

  async findOne(id: number, actor: Actor) {
    const call = await this.callRepo.findOneBy({ id, ...(actor.role === 'ADMIN' ? {} : { ownerId: actor.id }) });
    if (!call) throw new NotFoundException(`Không có cuộc gọi #${id}`);
    const [transcript, summary, actionItems] = await Promise.all([
      this.trRepo.findOneBy({ callId: id }),
      this.sumRepo.findOneBy({ callId: id }),
      this.itemRepo.find({ where: { callId: id }, order: { id: 'ASC' } }),
    ]);
    return { ...call, transcript, summary, actionItems };
  }
}