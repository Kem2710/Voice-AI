import { Body, Controller, ForbiddenException, Get, Header, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response, CookieOptions } from 'express';
import { AuthService, SESSION_COOKIE, SESSION_MS } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private config: ConfigService) {}
  private origin(req: Request) {
    if (req.get('origin') !== (this.config.get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:3000')) throw new ForbiddenException('Nguồn yêu cầu không hợp lệ.');
  }
  private cookie(): CookieOptions {
    return { httpOnly: true, secure: this.config.get<string>('NODE_ENV') === 'production', sameSite: 'strict', path: '/' };
  }
  private token(req: Request) {
    return req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  }
  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.origin(req); this.auth.limit(req.ip ?? 'unknown');
    const result = await this.auth.register(body, req.get('user-agent'));
    await this.auth.logout(this.token(req));
    res.clearCookie('voice_ai_session', { ...this.cookie(), path: '/auth' });
    res.cookie(SESSION_COOKIE, result.token, { ...this.cookie(), maxAge: SESSION_MS });
    return result.user;
  }
  @Post('login')
  @Header('Cache-Control', 'no-store')
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.origin(req); this.auth.limit(req.ip ?? 'unknown');
    const result = await this.auth.login(body, req.get('user-agent'));
    await this.auth.logout(this.token(req));
    res.clearCookie('voice_ai_session', { ...this.cookie(), path: '/auth' });
    res.cookie(SESSION_COOKIE, result.token, { ...this.cookie(), maxAge: SESSION_MS });
    return result.user;
  }
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: Request) { return this.auth.me(req.headers.cookie?.split(';').map(x => x.trim()).filter(x => x.startsWith(`${SESSION_COOKIE}=`)).at(-1)?.slice(SESSION_COOKIE.length + 1)); }
  @Post('profile')
  @Header('Cache-Control', 'no-store')
  updateProfile(@Body() body: unknown, @Req() req: Request) {
    this.origin(req); return this.auth.updateProfile(this.token(req), body);
  }
  @Post('password')
  @Header('Cache-Control', 'no-store')
  async password(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.origin(req); this.auth.limit(req.ip ?? 'unknown');
    await this.auth.changePassword(this.token(req), body);
    res.clearCookie(SESSION_COOKIE, this.cookie());
    return { ok: true };
  }
  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  sessions(@Req() req: Request) { return this.auth.listSessions(this.token(req)); }
  @Post('sessions/revoke')
  @Header('Cache-Control', 'no-store')
  revoke(@Body() body: unknown, @Req() req: Request) {
    this.origin(req); return this.auth.revokeSession(this.token(req), body);
  }
  @Post('logout-all')
  @Header('Cache-Control', 'no-store')
  async logoutAll(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.origin(req); await this.auth.logoutAll(this.token(req));
    res.clearCookie(SESSION_COOKIE, this.cookie());
    return { ok: true };
  }
  @Post('logout')
  @Header('Cache-Control', 'no-store')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.origin(req); await this.auth.logout(this.token(req));
    res.clearCookie(SESSION_COOKIE, this.cookie());
    res.clearCookie('voice_ai_session', { ...this.cookie(), path: '/auth' });
    return { ok: true };
  }
}
