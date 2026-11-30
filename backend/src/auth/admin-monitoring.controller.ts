import { Controller, Get, Query, UseGuards, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AccessGuard, AdminGuard } from './access.guard';

// The latest flag is calculated BEFORE any filtering, including failure-only filters.
const RUNS = `WITH combined AS (
  SELECT 'analysis:' || id AS key, "callId", flow, status, "createdAt" AS "startedAt", "finishedAt",
    error IS NOT NULL AS "hasError", false AS legacy, id AS ordinal,
    row_number() OVER(PARTITION BY "callId", flow ORDER BY id)::int AS "runNumber"
    FROM analyses WHERE flow IN ('quality','complaint','lead')
  UNION ALL
  SELECT 'summary:' || s."callId" || ':' || s.attempt, s."callId", 'summary', s.status,
    s."startedAt", s."finishedAt", s.error IS NOT NULL, s."finishedAt" IS NULL AND s.status IN ('DONE','FAILED'),
    s.attempt, CASE WHEN s.attempt > 0 THEN s.attempt ELSE NULL END FROM summary_runs s
  UNION ALL
  SELECT 'legacy:' || c.id, c.id, 'summary', c.status, c."summaryStartedAt", NULL::timestamptz,
    c.error IS NOT NULL, true, c."summaryAttempt", NULL::int FROM calls c
    WHERE (c."summaryAttempt" > 0 OR c."summaryStartedAt" IS NOT NULL OR c.status <> 'DONE' OR EXISTS(SELECT 1 FROM summaries s WHERE s."callId"=c.id))
    AND NOT EXISTS(SELECT 1 FROM summary_runs s WHERE s."callId"=c.id AND s.attempt=c."summaryAttempt")
), runs AS (
  SELECT *, row_number() OVER(PARTITION BY "callId",flow ORDER BY ordinal DESC)=1 AS latest,
    CASE WHEN "startedAt" IS NOT NULL AND "finishedAt" >= "startedAt" THEN extract(epoch FROM "finishedAt"-"startedAt")::float8 END AS seconds
  FROM combined
)`;

@Controller('admin/monitoring')
@UseGuards(AccessGuard, AdminGuard)
export class AdminMonitoringController {
  constructor(private db: DataSource, private config: ConfigService) {}

  @Get('health')
  async health() {
    const started = Date.now();
    const url = this.config.get<string>('N8N_HEALTH_URL') || 'http://localhost:5678/healthz';
    let n8n = { ok: false, status: null as number | null, ms: 0 };
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: 'error', cache: 'no-store' });
      n8n = { ok: res.ok, status: res.status, ms: Date.now()-started };
      await res.body?.cancel();
    } catch { n8n.ms = Date.now()-started; }
    let database = false;
    try { await this.db.query('SELECT 1'); database = true; } catch { /* no internal details */ }
    return { backend: true, database, n8n, checkedAt: new Date().toISOString() };
  }

  @Get('runs')
  async runs(@Query('flow') flow?: string, @Query('status') status?: string,
    @Query('callId') callId?: string, @Query('scope') scope?: string, @Query('page') page?: string) {
    if (flow && !['summary','quality','complaint','lead'].includes(flow)) throw new BadRequestException('Luồng không hợp lệ.');
    if (status && !['DONE','FAILED','PROCESSING','PENDING'].includes(status)) throw new BadRequestException('Trạng thái không hợp lệ.');
    if (scope && !['latest','all'].includes(scope)) throw new BadRequestException('Phạm vi không hợp lệ.');
    if (callId && (!/^\d{1,10}$/.test(callId) || Number(callId)<1 || Number(callId)>2147483647)) throw new BadRequestException('Mã cuộc gọi không hợp lệ.');
    const p = Math.max(1, Math.min(10000, Math.floor(Number(page)||1)));
    const params: (string|number)[] = [];
    const conditions = ['TRUE'];
    if (flow) { params.push(flow); conditions.push(`flow=$${params.length}`); }
    if (status) { params.push(status); conditions.push(`status=$${params.length}`); }
    if (callId) { params.push(Number(callId)); conditions.push(`"callId"=$${params.length}`); }
    if (scope === 'latest') conditions.push('latest');
    const where = conditions.join(' AND ');
    const [metrics, count, rows] = await Promise.all([
      this.db.query(`${RUNS} SELECT flow, count(*)::int AS total,
        count(*) FILTER(WHERE status='DONE')::int AS done,
        count(*) FILTER(WHERE status='FAILED')::int AS failed,
        count(*) FILTER(WHERE status NOT IN ('DONE','FAILED'))::int AS pending,
        count(*) FILTER(WHERE NOT latest)::int AS history,
        count(*) FILTER(WHERE seconds IS NOT NULL)::int AS measured,
        avg(seconds)::float8 AS "avgSeconds",
        count(*) FILTER(WHERE latest AND status='DONE')::int AS "latestDone",
        count(*) FILTER(WHERE latest AND status='FAILED')::int AS "latestFailed",
        count(*) FILTER(WHERE latest AND status NOT IN ('DONE','FAILED'))::int AS "latestPending"
        FROM runs GROUP BY flow ORDER BY flow`),
      this.db.query(`${RUNS} SELECT count(*)::int AS total FROM runs WHERE ${where}`, params),
      this.db.query(`${RUNS} SELECT key,"callId",flow,status,"startedAt","finishedAt", "runNumber",latest,legacy,seconds,
        CASE WHEN status='FAILED' THEN CASE WHEN "hasError" THEN 'Có lỗi xử lý; xem chi tiết cuộc gọi hoặc n8n.' ELSE 'Không có chi tiết lỗi.' END END AS "errorLabel"
        FROM runs WHERE ${where} ORDER BY "startedAt" DESC NULLS LAST, "callId" DESC, ordinal DESC, key LIMIT 20 OFFSET $${params.length+1}`, [...params,(p-1)*20]),
    ]);
    return { metrics, rows, total: count[0].total as number, page: p, pageSize: 20, checkedAt: new Date().toISOString() };
  }
}
