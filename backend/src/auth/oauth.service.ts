import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { LessThan, Repository } from 'typeorm';
import { AppSession, AppUser, OAuthIdentity, OAuthState } from './auth.entities';
import { AuthService } from './auth.service';

export type Provider = 'google' | 'facebook';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const OAUTH_TTL = 10 * 60 * 1000;
export const OAUTH_COOKIE = 'voice_ai_oauth_state';
const validHex = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const equal = (a: string, b: string) => timingSafeEqual(Buffer.from(a), Buffer.from(b));

@Injectable()
export class OAuthService {
  constructor(private config: ConfigService, private auth: AuthService,
    @InjectRepository(OAuthState) private states: Repository<OAuthState>,
    @InjectRepository(OAuthIdentity) private identities: Repository<OAuthIdentity>) {}

  provider(s: string): Provider {
    if (s !== 'google' && s !== 'facebook') throw new BadRequestException('Nhà cung cấp không hợp lệ.');
    return s;
  }
  private settings(provider: Provider) {
    const prefix = provider.toUpperCase();
    const id = this.config.get<string>(`${prefix}_CLIENT_ID`)?.trim();
    const secret = this.config.get<string>(`${prefix}_CLIENT_SECRET`)?.trim();
    const base = (this.config.get<string>('OAUTH_BACKEND_ORIGIN') ?? 'http://localhost:3001').replace(/\/$/, '');
    const version = this.config.get<string>('FACEBOOK_GRAPH_VERSION') ?? 'v27.0';
    if (!id || !secret || (provider === 'facebook' && !/^v\d+\.\d+$/.test(version))) throw new BadRequestException('Chưa cấu hình nhà cung cấp OAuth.');
    const redirect = `${base}/auth/oauth/${provider}/callback`;
    return { id, secret, redirect, version };
  }
  status() {
    const enabled = (p: Provider) => { try { this.settings(p); return true; } catch { return false; } };
    return { google: enabled('google'), facebook: enabled('facebook') };
  }
  async connected(token?: string) {
    const user = await this.auth.me(token);
    return (await this.identities.findBy({ userId: user.id })).map(i => i.provider);
  }
  async start(provider: Provider, sessionToken?: string, password?: unknown) {
    const c = this.settings(provider);
    let sessionHash: string | null = null;
    if (sessionToken !== undefined) {
      const actor = await this.auth.me(sessionToken);
      // Require the existing local password for linking, including ADMIN accounts.
      // Verify via scrypt directly; do not create a second login session.
      if (!actor.hasPassword || typeof password !== 'string' || !password || password.length > 128) throw new ForbiddenException('Cần xác nhận mật khẩu hiện tại để liên kết.');
      await this.auth.confirmPassword(actor.id, password);
      sessionHash = hash(sessionToken);
    }
    const state = randomBytes(32).toString('hex');
    const verifier = randomBytes(48).toString('base64url');
    await this.states.delete({ expiresAt: LessThan(new Date()) });
    await this.states.save(this.states.create({ stateHash: hash(state), provider, verifier, sessionHash, expiresAt: new Date(Date.now() + OAUTH_TTL) }));
    const url = new URL(provider === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth' : `https://www.facebook.com/${c.version}/dialog/oauth`);
    const params = { client_id: c.id, redirect_uri: c.redirect, response_type: 'code', state, scope: provider === 'google' ? 'openid email profile' : 'email,public_profile' };
    Object.entries(params).forEach(([k,v]) => url.searchParams.set(k,v));
    if (provider === 'google') {
      url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('prompt', 'select_account');
    }
    return { state, url: url.toString() };
  }
  private async json(url: string | URL, init?: RequestInit): Promise<Record<string, unknown>> {
    const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new UnauthorizedException('Nhà cung cấp OAuth từ chối yêu cầu.');
    const data: unknown = await r.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new UnauthorizedException('Phản hồi OAuth không hợp lệ.');
    return data as Record<string, unknown>;
  }
  private async profile(provider: Provider, code: string, verifier: string) {
    const c = this.settings(provider);
    const params = new URLSearchParams({ client_id: c.id, client_secret: c.secret, redirect_uri: c.redirect, code, grant_type: 'authorization_code' });
    let token: Record<string, unknown>;
    if (provider === 'google') {
      params.set('code_verifier', verifier);
      token = await this.json('https://oauth2.googleapis.com/token', { method: 'POST', body: params });
    } else {
      // Meta supports authorization-code exchange through its versioned Graph endpoint.
      const url = new URL(`https://graph.facebook.com/${c.version}/oauth/access_token`);
      url.search = params.toString();
      token = await this.json(url);
    }
    if (typeof token.access_token !== 'string' || !token.access_token) throw new UnauthorizedException('Không nhận được access token.');
    const access = token.access_token;
    let info: Record<string, unknown>;
    if (provider === 'google') {
      info = await this.json('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${access}` } });
      if (info.email_verified !== true) throw new ForbiddenException('Email Google chưa được xác minh.');
    } else {
      const url = new URL(`https://graph.facebook.com/${c.version}/me`);
      url.searchParams.set('fields','id,name,email');
      url.searchParams.set('appsecret_proof', createHmac('sha256', c.secret).update(access).digest('hex'));
      info = await this.json(url, { headers: { Authorization: `Bearer ${access}` } });
    }
    const subject = provider === 'google' ? info.sub : info.id;
    const email = typeof info.email === 'string' ? info.email.trim().toLowerCase() : '';
    if (typeof subject !== 'string' || !subject || subject.length > 255) throw new UnauthorizedException('Không có ID tài khoản hợp lệ.');
    const name = typeof info.name === 'string' ? info.name.trim().slice(0,100) : '';
    return { subject, email, name: name || 'Người dùng Voice AI' };
  }
  async finish(provider: Provider, state: unknown, cookie: unknown, code: unknown, agent?: string) {
    if (!validHex(state) || !validHex(cookie) || !equal(state,cookie) || typeof code !== 'string' || !code || code.length > 4096) throw new UnauthorizedException('Phiên OAuth không hợp lệ.');
    const stateHash = hash(state);
    const flow = await this.states.findOneBy({ stateHash });
    if (!flow || flow.provider !== provider || flow.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Phiên OAuth đã hết hạn.');
    const consumed = await this.states.delete({ stateHash });
    if (consumed.affected !== 1) throw new UnauthorizedException('Phiên OAuth đã được sử dụng.');
    const profile = await this.profile(provider, code, flow.verifier);
    const result = await this.identities.manager.transaction(async m => {
      const identities = m.getRepository(OAuthIdentity);
      const users = m.getRepository(AppUser);
      const existing = await identities.findOneBy({ provider, subject: profile.subject });
      if (flow.sessionHash) {
        const session = await m.findOneBy(AppSession, { tokenHash: flow.sessionHash });
        if (!session || session.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Phiên liên kết đã hết hạn.');
        const actor = await users.createQueryBuilder('u').where('u.id = :id', {id: session.userId}).setLock('pessimistic_write').getOne();
        if (!actor || actor.locked || !actor.hasPassword) throw new UnauthorizedException('Tài khoản không hợp lệ.');
        // Recheck session after locking user, so password changes invalidate linking.
        if (!await m.findOneBy(AppSession, { tokenHash: flow.sessionHash, userId: actor.id })) throw new UnauthorizedException('Phiên liên kết đã hết hạn.');
        if (existing && existing.userId !== actor.id) throw new ConflictException('Tài khoản mạng xã hội đã được liên kết.');
        if (!existing) {
          if (await identities.findOneBy({ provider, userId: actor.id })) throw new ConflictException('Đã liên kết nhà cung cấp này.');
          await identities.insert({ provider, subject: profile.subject, userId: actor.id });
        }
        return { linked: true as const };
      }
      if (existing) {
        const user = await users.createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id', {id: existing.userId}).getOne();
        if (!user || user.locked) throw new UnauthorizedException('Tài khoản không khả dụng.');
        return { linked: false as const, user };
      }
      if (profile.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) throw new BadRequestException('Nhà cung cấp không trả email hợp lệ.');
      if (await users.findOneBy({ email: profile.email })) throw new ConflictException('Email đã tồn tại. Đăng nhập bằng phương thức cũ rồi liên kết trong hồ sơ.');
      const passwordHash = `${randomBytes(16).toString('hex')}:${randomBytes(64).toString('hex')}`;
      const user = await users.save(users.create({ email: profile.email, name: profile.name, passwordHash, hasPassword: false, role: 'USER', locked: false, avatar: null }));
      await identities.insert({ provider, subject: profile.subject, userId: user.id });
      return { linked: false as const, user };
    });
    if (result.linked) return result;
    return { linked: false as const, ...await this.auth.newSession(result.user, agent) };
  }
}
