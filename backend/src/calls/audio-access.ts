import { createHmac, timingSafeEqual } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
function signature(secret: string, filename: string, expires: string) {
  return createHmac('sha256', secret).update(`audio:v1:${filename}:${expires}`).digest('hex');
}
export function audioUrl(config: ConfigService, filename: string) {
  const base = config.get<string>('PUBLIC_BACKEND_URL');
  const secret = config.get<string>('WEBHOOK_SECRET');
  if (!base || !secret) throw new Error('Thiếu PUBLIC_BACKEND_URL hoặc WEBHOOK_SECRET');
  const expires = String(Math.floor(Date.now() / 1000) + 900);
  return `${base.replace(/\/$/, '')}/uploads/${encodeURIComponent(filename)}?expires=${expires}&sig=${signature(secret, filename, expires)}`;
}
export function validAudioSignature(config: ConfigService, filename: string, expires: unknown, sig: unknown) {
  const secret = config.get<string>('WEBHOOK_SECRET');
  if (!secret || typeof expires !== 'string' || !/^\d{10}$/.test(expires) || Number(expires) < Math.floor(Date.now()/1000) || typeof sig !== 'string' || !/^[a-f0-9]{64}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(signature(secret, filename, expires), 'hex'));
}
