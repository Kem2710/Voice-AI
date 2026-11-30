import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AccessGuard, AdminGuard } from './access.guard';

@Controller('admin')
@UseGuards(AccessGuard, AdminGuard)
export class AdminOverviewController {
  constructor(private db: DataSource) {}

  @Get('overview')
  async overview() {
    const [users, calls, methods, trend, flows] = await Promise.all([
      this.db.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE NOT locked)::int AS active,
        count(*) FILTER (WHERE locked)::int AS locked, count(*) FILTER (WHERE role = 'ADMIN')::int AS admins,
        count(*) FILTER (WHERE "createdAt" >= date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS today
        FROM app_users`),
      this.db.query(`WITH latest AS (SELECT DISTINCT ON ("callId", flow) "callId", status FROM analyses ORDER BY "callId", flow, id DESC), states AS (
        SELECT c."ownerId", CASE WHEN c.status IN ('PENDING','PROCESSING') OR EXISTS (SELECT 1 FROM latest a WHERE a."callId"=c.id AND a.status='PROCESSING') THEN 'PROCESSING'
        WHEN c.status='FAILED' OR EXISTS (SELECT 1 FROM latest a WHERE a."callId"=c.id AND a.status='FAILED') THEN 'FAILED' ELSE 'DONE' END AS status FROM calls c)
        SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'DONE')::int AS done,
        count(*) FILTER (WHERE status = 'FAILED')::int AS failed,
        count(*) FILTER (WHERE status IN ('PROCESSING','PENDING'))::int AS pending,
        count(*) FILTER (WHERE "ownerId" IS NULL)::int AS legacy FROM states`),
      this.db.query(`SELECT (SELECT count(*)::int FROM app_users WHERE "hasPassword") AS password,
        (SELECT count(DISTINCT "userId")::int FROM app_oauth_identities WHERE provider = 'google') AS google,
        (SELECT count(DISTINCT "userId")::int FROM app_oauth_identities WHERE provider = 'facebook') AS facebook`),
      this.db.query(`WITH days AS (SELECT generate_series((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 29,
        (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, interval '1 day')::date AS day),
        registrations AS (SELECT ("createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*)::int AS total FROM app_users
        WHERE "createdAt" >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 29)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' GROUP BY 1)
        SELECT to_char(days.day, 'DD/MM') AS day, coalesce(registrations.total,0)::int AS count FROM days LEFT JOIN registrations USING(day) ORDER BY days.day`),
      this.db.query(`SELECT flow, count(*)::int AS total, count(*) FILTER (WHERE status = 'DONE')::int AS done,
        count(*) FILTER (WHERE status = 'FAILED')::int AS failed, count(*) FILTER (WHERE status NOT IN ('DONE','FAILED'))::int AS pending FROM analyses GROUP BY flow ORDER BY flow`),
    ]);
    return { users: users[0], calls: calls[0], methods: methods[0], trend, flows, checkedAt: new Date().toISOString() };
  }

  @Get('audit')
  async audit(@Query('page') page?: string) {
    const p = Math.min(100000, Math.max(1, Math.floor(Number(page) || 1)));
    const [{total}] = await this.db.query('SELECT count(*)::int AS total FROM app_admin_audit');
    const rows = await this.db.query(`SELECT a.id, a."createdAt", a."before", a."after",
      coalesce(actor.name, 'Tài khoản không còn tồn tại') AS "actorName",
      coalesce(target.name, 'Tài khoản không còn tồn tại') AS "targetName", target.email AS "targetEmail"
      FROM app_admin_audit a LEFT JOIN app_users actor ON actor.id = a."actorId"
      LEFT JOIN app_users target ON target.id = a."targetId" ORDER BY a."createdAt" DESC, a.id LIMIT 20 OFFSET $1`, [(p - 1) * 20]);
    return { rows, total, page: p, pageSize: 20 };
  }
}
