import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AccessGuard, AdminGuard } from './access.guard';
import type { AuthRequest } from './access.guard';
import { AppUser, AppSession, AdminAudit } from './auth.entities';
@Controller('admin/users')
@UseGuards(AccessGuard, AdminGuard)
export class AdminController {
  constructor(private db: DataSource) {}
  @Get()
  list() { return this.db.getRepository(AppUser).find({ select: { id:true, name:true, email:true, role:true, locked:true, createdAt:true }, order: { createdAt:'DESC' } }); }
  @Get('directory')
  async directory(@Query('q') q?: string, @Query('role') role?: string, @Query('state') state?: string, @Query('page') page?: string) {
    const search = typeof q === 'string' ? q.trim().slice(0, 100) : '';
    const p = Math.min(100000, Math.max(1, Math.floor(Number(page) || 1)));
    const args: unknown[] = [];
    const where: string[] = [];
    if (search) { args.push(search); where.push(`(strpos(lower(u.name), lower($${args.length})) > 0 OR strpos(lower(u.email), lower($${args.length})) > 0)`); }
    if (role === 'USER' || role === 'ADMIN') { args.push(role); where.push(`u.role = $${args.length}`); }
    if (state === 'active' || state === 'locked') { args.push(state === 'locked'); where.push(`u.locked = $${args.length}`); }
    const filter = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const [{total}] = await this.db.query(`SELECT count(*)::int AS total FROM app_users u${filter}`, args);
    const rows = await this.db.query(`SELECT u.id, u.name, u.email, u.role, u.locked, u."createdAt", u."hasPassword",
      (SELECT count(*)::int FROM calls c WHERE c."ownerId" = u.id) AS "callCount",
      ARRAY(SELECT o.provider FROM app_oauth_identities o WHERE o."userId" = u.id ORDER BY o.provider) AS providers
      FROM app_users u${filter} ORDER BY u."createdAt" DESC, u.id LIMIT 15 OFFSET $${args.length + 1}`, [...args, (p - 1) * 15]);
    return { rows, total, page: p, pageSize: 15 };
  }
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthRequest) {
    if (id === req.actor.id) throw new BadRequestException('Không thể thay đổi quyền hoặc khóa chính mình.');
    const b = (body ?? {}) as Record<string, unknown>;
    if (b.role !== undefined && b.role !== 'USER' && b.role !== 'ADMIN') throw new BadRequestException('Vai trò không hợp lệ.');
    if (b.locked !== undefined && typeof b.locked !== 'boolean') throw new BadRequestException('Trạng thái không hợp lệ.');
    if (b.role === undefined && b.locked === undefined) throw new BadRequestException('Thiếu thông tin cập nhật.');
    return this.db.transaction(async m => {
      await m.query('LOCK TABLE app_users IN SHARE ROW EXCLUSIVE MODE');
      const actor = await m.findOneBy(AppUser, { id: req.actor.id });
      if (!actor || actor.locked || actor.role !== 'ADMIN') throw new ForbiddenException();
      const target = await m.findOneBy(AppUser, { id });
      if (!target) throw new NotFoundException();
      const before = { role: target.role, locked: target.locked };
      if (b.role === 'USER' || b.role === 'ADMIN') target.role = b.role;
      if (typeof b.locked === 'boolean') target.locked = b.locked;
      await m.save(AppUser, target);
      if (before.role !== target.role || before.locked !== target.locked) {
        await m.delete(AppSession, { userId: id });
        await m.save(AdminAudit, { actorId: actor.id, targetId: id, before, after: { role: target.role, locked: target.locked } });
      }
      return { id:target.id, name:target.name, email:target.email, role:target.role, locked:target.locked, createdAt:target.createdAt };
    });
  }
}
