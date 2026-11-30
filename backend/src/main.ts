import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { securityHeaders, createRateLimiter } from './security/protection';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use(securityHeaders);
  app.enableCors({ origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000', credentials: true });
  mkdirSync('uploads', { recursive: true });
  app.use(createRateLimiter());
  app.useBodyParser('json', { limit: '512kb' });
  app.use((_req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });
  await app.listen(3001);
}
bootstrap();