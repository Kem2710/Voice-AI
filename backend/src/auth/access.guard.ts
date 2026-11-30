import { CanActivate, ExecutionContext, Injectable, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AuthService, SESSION_COOKIE } from './auth.service';
export type Actor = Awaited<ReturnType<AuthService['me']>>;
export type AuthRequest = Request & { actor: Actor };
export function sessionToken(req: Request) {
  return req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
}
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private auth: AuthService, private config: ConfigService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('origin') !== (this.config.get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:3000')) throw new ForbiddenException('Nguồn yêu cầu không hợp lệ.');
    req.actor = await this.auth.me(sessionToken(req));
    return true;
  }
}
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (ctx.switchToHttp().getRequest<AuthRequest>().actor?.role !== 'ADMIN') throw new ForbiddenException('Chỉ quản trị viên.');
    return true;
  }
}
