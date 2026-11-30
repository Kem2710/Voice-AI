import { Controller, Get, Head, Param, Req, Res, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { join, extname } from 'node:path';
import { AuthService } from '../auth/auth.service';
import { sessionToken } from '../auth/access.guard';
import { CallsService } from './calls.service';
import { validAudioSignature } from './audio-access';
@Controller('uploads')
export class AudioController {
  constructor(private auth: AuthService, private calls: CallsService, private config: ConfigService) {}
  @Get(':filename')
  async read(@Param('filename') filename: string, @Req() req: Request, @Res() res: Response) {
    if (!/^\d+-[a-f0-9]{8}(\.[A-Za-z0-9]{1,10})?$/.test(filename)) throw new NotFoundException();
    if (!validAudioSignature(this.config, filename, req.query.expires, req.query.sig)) {
      const actor = await this.auth.me(sessionToken(req));
      if (!await this.calls.canReadAudio(filename, actor)) throw new NotFoundException();
    }
    const mime: Record<string,string> = { '.mp3':'audio/mpeg', '.wav':'audio/wav', '.m4a':'audio/mp4', '.aac':'audio/aac', '.ogg':'audio/ogg', '.opus':'audio/ogg', '.flac':'audio/flac', '.webm':'audio/webm', '.mp4':'audio/mp4', '.aiff':'audio/aiff', '.aif':'audio/aiff' };
    res.set({ 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"default-src 'none'; sandbox", 'Content-Type':mime[extname(filename).toLowerCase()] ?? 'application/octet-stream' });
    res.sendFile(filename, { root: join(process.cwd(), 'uploads'), cacheControl: false, lastModified: false });
  }
}
