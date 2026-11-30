import { Body, Controller, ForbiddenException, Get, Header, Param, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response, CookieOptions } from 'express';
import { AuthService, SESSION_COOKIE, SESSION_MS } from './auth.service';
import { OAuthService, OAUTH_COOKIE, OAUTH_TTL } from './oauth.service';

@Controller('auth/oauth')
export class OAuthController {
  constructor(private oauth: OAuthService, private auth: AuthService, private config: ConfigService) {}
  private frontend() { return (this.config.get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:3000').replace(/\/$/, ''); }
  private cookie(req: Request, name: string) { return req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`))?.slice(name.length + 1); }
  private options(): CookieOptions { return { httpOnly: true, secure: this.config.get<string>('NODE_ENV') === 'production' || this.config.get<string>('OAUTH_BACKEND_ORIGIN')?.startsWith('https://') === true, sameSite: 'lax', path: '/auth/oauth' }; }
  @Get('status') @Header('Cache-Control', 'no-store')
  status() { return this.oauth.status(); }
  @Get('connected') @Header('Cache-Control', 'no-store')
  connected(@Req() req: Request) { return this.oauth.connected(this.cookie(req, SESSION_COOKIE)); }
  @Get(':provider/start')
  async start(@Param('provider') name: string, @Req() req: Request, @Res() res: Response) {
    this.auth.limit(req.ip ?? 'unknown');
    const flow = await this.oauth.start(this.oauth.provider(name));
    res.cookie(OAUTH_COOKIE, flow.state, { ...this.options(), maxAge: OAUTH_TTL });
    res.redirect(flow.url);
  }
  @Post(':provider/link')
  async link(@Param('provider') name: string, @Body() body: { password?: unknown }, @Req() req: Request, @Res({passthrough:true}) res: Response) {
    if (req.get('origin') !== this.frontend()) throw new ForbiddenException('Nguồn yêu cầu không hợp lệ.');
    this.auth.limit(req.ip ?? 'unknown');
    const session = this.cookie(req, SESSION_COOKIE);
    if (!session) throw new UnauthorizedException('Bạn chưa đăng nhập.');
    const flow = await this.oauth.start(this.oauth.provider(name), session, body?.password);
    res.cookie(OAUTH_COOKIE, flow.state, { ...this.options(), maxAge: OAUTH_TTL });
    return { url: flow.url };
  }
  @Get(':provider/callback')
  async callback(@Param('provider') name: string, @Query('state') state: unknown, @Query('code') code: unknown, @Req() req: Request, @Res() res: Response) {
    res.setHeader('Referrer-Policy', 'no-referrer');
    const browserState = this.cookie(req, OAUTH_COOKIE);
    res.clearCookie(OAUTH_COOKIE, this.options());
    try {
      const result = await this.oauth.finish(this.oauth.provider(name), state, browserState, code, req.get('user-agent'));
      if (result.linked) { res.redirect(`${this.frontend()}/profile?oauth=linked`); return; }
      // A fresh session cookie is issued after the OAuth callback. The regular API still uses the existing auth guard.
      res.cookie(SESSION_COOKIE, result.token, { httpOnly: true, secure: this.options().secure, sameSite: 'strict', path: '/', maxAge: SESSION_MS });
      res.redirect(`${this.frontend()}/?oauth=success`);
    } catch (e) {
      const status = typeof (e as {getStatus?: unknown})?.getStatus === 'function' ? (e as {getStatus:()=>number}).getStatus() : 0;
      res.redirect(`${this.frontend()}/login?oauth=${status === 409 || (e as {code?:string})?.code === '23505' ? 'conflict' : 'failed'}`);
    }
  }
}
