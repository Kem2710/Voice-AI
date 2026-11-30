import { timingSafeEqual, createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export function secretMatches(expected: unknown, supplied: unknown): boolean {
  if (typeof expected !== 'string' || !expected || typeof supplied !== 'string' || supplied.length > 512) return false;
  const hash = (v: string) => createHash('sha256').update(v).digest();
  return timingSafeEqual(hash(expected), hash(supplied));
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.removeHeader('X-Powered-By');
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
  next();
}

// Process-local fixed window, intentionally bounded. Proxy trust must be configured at deployment.
export function createRateLimiter(now = Date.now) {
  const buckets = new Map<string, { count: number; expires: number }>();
  let lastSweep = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'OPTIONS') return next();
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    const group = req.method === 'POST' && path === '/calls' ? 'upload' : req.method === 'POST' && /^\/calls\/\d+\/retry\/[^/]+$/.test(path) ? 'retry' : 'general';
    const limit = group === 'upload' ? 20 : group === 'retry' ? 30 : 600;
    const t = now();
    if (t - lastSweep >= 60000) { for (const [key, value] of buckets) if (value.expires <= t) buckets.delete(key); lastSweep = t; }
    const key = `${req.ip ?? req.socket.remoteAddress ?? 'unknown'}:${group}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.expires <= t) {
      if (!bucket && buckets.size >= 20000) { res.setHeader('Retry-After', '60'); res.status(429).json({ statusCode: 429, message: 'Hệ thống đang bận. Thử lại sau.' }); return; }
      bucket = { count: 0, expires: t + 60000 }; buckets.set(key, bucket);
    }
    if (++bucket.count > limit) { res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.expires-t)/1000)))); res.status(429).json({statusCode:429,message:'Quá nhiều yêu cầu. Vui lòng thử lại sau.'}); return; }
    next();
  };
}
