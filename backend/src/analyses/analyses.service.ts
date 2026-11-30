import type { Actor } from '../auth/access.guard';
import { validateCallback } from '../security/callback-validation';
import { audioUrl } from '../calls/audio-access';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Call } from '../calls/entities';
import { Analysis, Lead, Ticket } from './analysis.entities';

const FLOWS = ['quality', 'complaint', 'lead'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const TICKET_STATUS = ['OPEN', 'IN_PROGRESS', 'RESOLVED'];

@Injectable()
export class AnalysesService {
  constructor(
    @InjectRepository(Analysis) private repo: Repository<Analysis>,
    @InjectRepository(Ticket) private tickets: Repository<Ticket>,
    @InjectRepository(Lead) private leads: Repository<Lead>,
    private dataSource: DataSource,
    private config: ConfigService,
  ) {}

  // Tạo 1 dòng analysis cho mỗi luồng được chọn rồi gọi webhook n8n tương ứng
  async dispatch(call: Call, flows: string[]) {
    const selected = [...new Set(flows)].filter((f) => FLOWS.includes(f));

    for (const flow of selected) {
      const a = await this.repo.save(
        this.repo.create({ callId: call.id, flow, status: 'PROCESSING' }),
      );
      await this.send(call, a);
    }
  }

  async retry(callId: number, flow: string, actor: Actor) {
    if (!FLOWS.includes(flow)) throw new BadRequestException('Luồng không hợp lệ.');
    const { call, attempt } = await this.dataSource.transaction(async m => {
      const call = await m.findOne(Call, { where: { id: callId, ...(actor.role === 'ADMIN' ? {} : { ownerId: actor.id }) }, lock: { mode: 'pessimistic_write' } });
      if (!call) throw new NotFoundException('Không tìm thấy cuộc gọi.');
      const latest = await m.findOne(Analysis, { where: { callId, flow }, order: { id: 'DESC' } });
      if (!latest || latest.status !== 'FAILED') throw new ConflictException('Chỉ thử lại luồng thất bại.');
      const attempt = await m.save(Analysis, m.create(Analysis, { callId, flow, status: 'PROCESSING' }));
      return { call, attempt };
    });
    await this.send(call, attempt);
    return { ok: true };
  }

  private async send(call: Call, a: Analysis) {
      const flow = a.flow;
      const base = this.config.get<string>('PUBLIC_BACKEND_URL');
      const key = `N8N_WEBHOOK_${flow.toUpperCase()}`;
      try {
        const url = this.config.get<string>(key);
        if (!url) throw new Error(`Thiếu biến ${key} trong .env`);
        const res = await fetch(url, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(25000),
          headers: {
            'Content-Type': 'application/json',
            'x-webhook-secret': this.config.get<string>('WEBHOOK_SECRET')!,
          },
          body: JSON.stringify({
            callId: call.id,
            analysisId: a.id,
            flow,
            audioUrl: audioUrl(this.config, call.audioFilename),
            callbackUrl: `${base}/analyses/${a.id}/result`,
            failUrl: `${base}/analyses/${a.id}/fail`,
            customerName: call.customerName,
            phone: call.phone,
          }),
        });
        if (!res.ok) throw new Error(`n8n trả về HTTP ${res.status}`);
      } catch (e) {
        if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) return;
        await this.markFailed(a.id, 'Không nhận được xác nhận từ n8n. Kiểm tra webhook hoặc thử lại.');
      }
  }

  // n8n gọi về khi xong: lưu JSON và ghi thêm vào bảng riêng (ticket, lead)
  async saveResult(id: number, p: Record<string, any>) {
    const a = await this.repo.findOneBy({ id });
    if (!a) throw new NotFoundException(`Không có analysis #${id}`);
    p = validateCallback(a.flow, p);

    await this.dataSource.transaction(async (m) => {
      await m.findOne(Call, { where: { id: a.callId }, lock: { mode: 'pessimistic_write' } });
      const current = await m.findOne(Analysis, { where: { id }, lock: { mode: 'pessimistic_write' } });
      const latest = await m.findOne(Analysis, { where: { callId: a.callId, flow: a.flow }, order: { id: 'DESC' } });
      if (current?.status !== 'PROCESSING' || latest?.id !== id) return;
      await m.update(Analysis, id, {
        status: 'DONE',
        finishedAt: new Date(),
        result: p as any,
        error: null,
      });

      if (a.flow === 'complaint') {
        await m.delete(Ticket, { callId: a.callId });
        if (p.is_complaint) {
          await m.save(Ticket, {
            callId: a.callId,
            title: String(p.title ?? 'Khiếu nại từ cuộc gọi').slice(0, 200),
            category: p.category ?? null,
            priority: PRIORITIES.includes(p.priority) ? p.priority : 'medium',
            escalated: p.escalate === true,
            description: p.description ?? null,
          });
        }
      }

      if (a.flow === 'lead') {
        await m.delete(Lead, { callId: a.callId });
        const score = Math.max(0, Math.min(100, Math.round(Number(p.score) || 0)));
        await m.save(Lead, {
          callId: a.callId,
          name: p.name ?? null,
          phone: p.phone ?? null,
          score,
          stage: score >= 70 ? 'hot' : score >= 40 ? 'warm' : 'cold',
          interest: p.interest ?? null,
          notes: p.notes ?? null,
        });
      }
    });
    return { ok: true };
  }

  async markFailed(id: number, error: string) {
    await this.repo.update({ id, status: 'PROCESSING' }, { status: 'FAILED', finishedAt: new Date(), error: String(error).slice(0, 500) });
    return { ok: true };
  }

  list(actor: Actor, callId?: number) {
    const qb = this.repo.createQueryBuilder('a').innerJoin('a.call', 'c');
    if (actor.role !== 'ADMIN') qb.andWhere('c."ownerId" = :ownerId', { ownerId: actor.id });
    if (callId !== undefined) qb.andWhere('a."callId" = :callId', { callId });
    else qb.andWhere('NOT EXISTS (SELECT 1 FROM analyses newer WHERE newer."callId" = a."callId" AND newer.flow = a.flow AND newer.id > a.id)');
    return qb.orderBy('a.id', 'DESC').getMany();
  }

  listTickets(actor: Actor) {
    return this.tickets.find({ where: actor.role === 'ADMIN' ? {} : { call: { ownerId: actor.id } }, order: { createdAt: 'DESC' } });
  }

  async updateTicket(id: number, b: { status?: string; escalated?: boolean }, actor: Actor) {
    const target = await this.tickets.findOne({ where: { id, ...(actor.role === 'ADMIN' ? {} : { call: { ownerId: actor.id } }) } });
    if (!target) throw new NotFoundException();
    const patch: Partial<Ticket> = {};
    if (b.status && TICKET_STATUS.includes(b.status)) patch.status = b.status;
    if (typeof b.escalated === 'boolean') patch.escalated = b.escalated;
    if (Object.keys(patch).length) await this.tickets.update(id, patch);
    return this.tickets.findOneBy({ id });
  }

  listLeads(actor: Actor) {
    return this.leads.find({ where: actor.role === 'ADMIN' ? {} : { call: { ownerId: actor.id } }, order: { score: 'DESC', createdAt: 'DESC' } });
  }

  // Số liệu cho dashboard
  async stats(actor: Actor) {
    const admin = actor.role === 'ADMIN';
    const args = admin ? [] : [actor.id];
    const own = admin ? 'TRUE' : '"ownerId" = $1';
    const related = admin ? 'TRUE' : '"callId" IN (SELECT id FROM calls WHERE "ownerId" = $1)';
    const [calls] = await this.dataSource.query(
      `WITH latest AS (SELECT DISTINCT ON ("callId", flow) "callId", status FROM analyses ORDER BY "callId", flow, id DESC),
       states AS (SELECT c.id, CASE WHEN c.status IN ('PENDING','PROCESSING') OR EXISTS (SELECT 1 FROM latest a WHERE a."callId"=c.id AND a.status='PROCESSING') THEN 'PROCESSING'
       WHEN c.status='FAILED' OR EXISTS (SELECT 1 FROM latest a WHERE a."callId"=c.id AND a.status='FAILED') THEN 'FAILED' ELSE 'DONE' END AS status FROM calls c WHERE ${own})
       SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status='DONE')::int AS done, COUNT(*) FILTER (WHERE status='FAILED')::int AS failed FROM states`, args,
    );
    const sentiment = await this.dataSource.query(
      `SELECT sentiment, COUNT(*)::int AS count FROM summaries WHERE ${related} GROUP BY sentiment`, args,
    );
    const [quality] = await this.dataSource.query(
      `SELECT ROUND(AVG((result->>'score_total')::numeric), 1) AS avg
       FROM (SELECT DISTINCT ON ("callId", flow) * FROM analyses ORDER BY "callId", flow, id DESC) latest
       WHERE flow='quality' AND status='DONE'
         AND (result->>'score_total') ~ '^[0-9]+([.][0-9]+)?$' AND ${related}`, args,
    );
    const tickets = await this.dataSource.query(
      `SELECT status, COUNT(*)::int AS count FROM tickets WHERE ${related} GROUP BY status`, args,
    );
    const leads = await this.dataSource.query(
      `SELECT stage, COUNT(*)::int AS count FROM leads WHERE ${related} GROUP BY stage`, args,
    );
    const perDay = await this.dataSource.query(
      `SELECT to_char("createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS count
       FROM calls WHERE ${own} GROUP BY 1 ORDER BY 1 DESC LIMIT 14`, args,
    );
    return {
      calls,
      sentiment,
      avgQuality: quality?.avg ? Number(quality.avg) : null,
      tickets,
      leads,
      perDay: perDay.reverse(),
    };
  }
}