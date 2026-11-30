import { BadRequestException, ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { LessThan, Repository } from 'typeorm';
import { AppSession, AppUser } from './auth.entities';

export const SESSION_COOKIE = 'voice_ai_session_v2';
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const derive = (password: string, salt: string): Promise<Buffer> => new Promise((resolve, reject) => {
  scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
});

@Injectable()
export class AuthService {
  private attempts = new Map<string, { count: number; until: number }>();
  constructor(@InjectRepository(AppUser) private users: Repository<AppUser>, @InjectRepository(AppSession) private sessions: Repository<AppSession>) {}

  limit(ip: string) {
    const now = Date.now();
    for (const [key, value] of this.attempts) if (value.until <= now) this.attempts.delete(key);
    const previous = this.attempts.get(ip);
    if (previous && previous.count >= 12) throw new HttpException('Quá nhiều yêu cầu. Hãy thử lại sau 15 phút.', 429);
    if (!previous && this.attempts.size >= 10000) throw new HttpException('Hệ thống đang bận.', 429);
    this.attempts.set(ip, { count: (previous?.count ?? 0) + 1, until: previous?.until ?? now + 15 * 60 * 1000 });
  }

  private credentials(body: unknown, registering = false) {
    const b = (body ?? {}) as Record<string, unknown>;
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const password = typeof b.password === 'string' ? b.password : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Email không hợp lệ.');
    if (!password || password.length > 128 || (registering && password.length < 10)) throw new BadRequestException('Mật khẩu phải từ 10 đến 128 ký tự khi đăng ký.');
    return { email, password };
  }

  private publicUser(u: AppUser) { return { id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt, avatar: u.avatar ?? null, hasPassword: u.hasPassword }; }

  async register(body: unknown, userAgent?: string) {
    const { email, password } = this.credentials(body, true);
    const raw = (body as Record<string, unknown>).name;
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!name || name.length > 100) throw new BadRequestException('Tên phải từ 1 đến 100 ký tự.');
    const salt = randomBytes(16).toString('hex');
    const passwordHash = `${salt}:${(await derive(password, salt)).toString('hex')}`;
    let user: AppUser;
    try { user = await this.users.save(this.users.create({ email, name, passwordHash, hasPassword: true, role: 'USER' })); }
    catch (error) {
      if ((error as { code?: string }).code === '23505') throw new ConflictException('Email này đã được đăng ký.');
      throw error;
    }
    return this.newSession(user, userAgent);
  }

  async login(body: unknown, userAgent?: string) {
    const { email, password } = this.credentials(body);
    const user = await this.users.createQueryBuilder('u').addSelect('u.passwordHash').where('u.email = :email', { email }).getOne();
    const [salt, stored] = (user?.passwordHash ?? `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
    const actual = await derive(password, salt);
    const expected = Buffer.from(stored, 'hex');
    if (!user || !user.hasPassword || user.locked || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    return this.newSession(user, userAgent);
  }

  async confirmPassword(id: string, password: string) {
    const user = await this.users.createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id', { id }).getOne();
    if (!user || user.locked || !user.hasPassword) throw new UnauthorizedException('Không thể xác nhận tài khoản.');
    const [salt, stored] = user.passwordHash.split(':');
    const actual = await derive(password, salt);
    const expected = Buffer.from(stored, 'hex');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new BadRequestException('Mật khẩu hiện tại không đúng.');
  }

  async newSession(user: AppUser, userAgent?: string) {
    return this.users.manager.transaction(async m => {
      const current = await m.getRepository(AppUser).createQueryBuilder('u').addSelect('u.passwordHash')
        .where('u.id = :id', { id: user.id }).setLock('pessimistic_write').getOne();
      if (!current || current.locked || current.passwordHash !== user.passwordHash) throw new UnauthorizedException('Vui lòng đăng nhập lại.');
      await m.delete(AppSession, { expiresAt: LessThan(new Date()) });
      const token = randomBytes(32).toString('hex');
      await m.save(AppSession, m.create(AppSession, { tokenHash: digest(token), userId: current.id, expiresAt: new Date(Date.now() + SESSION_MS), createdAt: new Date(), userAgent: userAgent?.slice(0, 300) || null }));
      return { token, user: this.publicUser(current) };
    });
  }

  async me(token?: string) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new UnauthorizedException('Bạn chưa đăng nhập.');
    const session = await this.sessions.findOne({ where: { tokenHash: digest(token) }, relations: { user: true } });
    if (!session || session.user.locked || session.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Phiên đăng nhập đã hết hạn.');
    return this.publicUser(session.user);
  }

  async updateProfile(token: string | undefined, body: unknown) {
    const actor = await this.me(token);
    const b = (body ?? {}) as Record<string, unknown>;
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name || name.length > 100) throw new BadRequestException('Tên phải từ 1 đến 100 ký tự.');
    const changes: { name: string; avatar?: string | null } = { name };
    if (b.avatar !== undefined) {
      if (b.avatar === null) changes.avatar = null;
      else {
        if (typeof b.avatar !== 'string' || b.avatar.length > 80023 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.avatar)) throw new BadRequestException('Ảnh JPEG không hợp lệ hoặc vượt quá 60 KB.');
        const encoded = b.avatar.slice('data:image/jpeg;base64,'.length);
        const bytes = Buffer.from(encoded, 'base64');
        if (bytes.length < 4 || bytes.length > 60000 || bytes.toString('base64') !== encoded || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) throw new BadRequestException('Ảnh JPEG không hợp lệ.');
        changes.avatar = b.avatar;
      }
    }
    await this.users.update({ id: actor.id, locked: false }, changes);
    return this.me(token);
  }

  async changePassword(token: string | undefined, body: unknown) {
    const actor = await this.me(token);
    const b = (body ?? {}) as Record<string, unknown>;
    const current = b.currentPassword, next = b.newPassword;
    if (typeof current !== 'string' || !current || current.length > 128 || typeof next !== 'string' || next.length < 10 || next.length > 128) throw new BadRequestException('Mật khẩu mới phải từ 10 đến 128 ký tự.');
    if (current === next) throw new BadRequestException('Mật khẩu mới phải khác mật khẩu hiện tại.');
    await this.users.manager.transaction(async m => {
      const u = await m.getRepository(AppUser).createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id', { id: actor.id }).setLock('pessimistic_write').getOne();
      const session = await m.findOneBy(AppSession, { tokenHash: digest(token!), userId: actor.id });
      if (!u || !u.hasPassword || u.locked || !session || session.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Phiên đăng nhập đã hết hạn.');
      const [salt, stored] = u.passwordHash.split(':');
      const actual = await derive(current, salt);
      const expected = Buffer.from(stored, 'hex');
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new BadRequestException('Mật khẩu hiện tại không đúng.');
      const newSalt = randomBytes(16).toString('hex');
      await m.update(AppUser, u.id, { passwordHash: `${newSalt}:${(await derive(next, newSalt)).toString('hex')}` });
      await m.delete(AppSession, { userId: u.id });
    });
  }

  async listSessions(token?: string) {
    const actor = await this.me(token);
    const sessions = await this.sessions.find({ where: { userId: actor.id }, order: { expiresAt: 'DESC' } });
    return sessions.filter(s => s.expiresAt.getTime() > Date.now()).map(s => ({ id: digest(s.tokenHash), current: s.tokenHash === digest(token!), createdAt: s.createdAt, expiresAt: s.expiresAt, userAgent: s.userAgent }));
  }

  async revokeSession(token: string | undefined, body: unknown) {
    const actor = await this.me(token);
    const id = (body as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw new BadRequestException('Phiên không hợp lệ.');
    const sessions = await this.sessions.findBy({ userId: actor.id });
    const target = sessions.find(s => digest(s.tokenHash) === id);
    if (target?.tokenHash === digest(token!)) throw new BadRequestException('Dùng chức năng đăng xuất để kết thúc phiên hiện tại.');
    if (target) await this.sessions.delete({ userId: actor.id, tokenHash: target.tokenHash });
    return { ok: true };
  }

  async logoutAll(token?: string) {
    const actor = await this.me(token);
    await this.sessions.delete({ userId: actor.id });
  }

  async logout(token?: string) {
    if (token && /^[a-f0-9]{64}$/.test(token)) await this.sessions.delete({ tokenHash: digest(token) });
  }
}
