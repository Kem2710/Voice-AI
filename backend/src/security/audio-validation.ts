import { BadRequestException } from '@nestjs/common';
import { open } from 'node:fs/promises';
import { extname } from 'node:path';
export const MAX_AUDIO_BYTES = 14 * 1024 * 1024;
const extensions = new Set(['.mp3','.wav','.m4a','.mp4','.aac','.ogg','.opus','.flac','.aiff','.aif']);
export function audioExtension(name: string) { const ext = extname(name).toLowerCase(); if (!extensions.has(ext)) throw new BadRequestException('Định dạng audio không được hỗ trợ.'); return ext; }
export function matchesAudioHeader(ext: string, b: Buffer): boolean {
  if (b.length < 12) return false;
  const s = (start: number, end: number) => b.toString('ascii', start, end);
  switch(ext) {
    case '.wav': return (s(0,4)==='RIFF' || s(0,4)==='RF64') && s(8,12)==='WAVE';
    case '.mp3': return s(0,3)==='ID3' || (b[0]===255 && (b[1]&0xe0)===0xe0 && (b[1]&0x06)!==0);
    case '.aac': return b[0]===255 && (b[1]&0xf6)===0xf0;
    case '.m4a': case '.mp4': return s(4,8)==='ftyp';
    case '.flac': return s(0,4)==='fLaC';
    case '.ogg': case '.opus': return s(0,4)==='OggS';
    case '.aiff': case '.aif': return s(0,4)==='FORM' && ['AIFF','AIFC'].includes(s(8,12));
    default: return false;
  }
}
export async function validateAudio(file: Express.Multer.File) {
  if (!file.size || file.size > MAX_AUDIO_BYTES) throw new BadRequestException('File audio rỗng hoặc vượt quá 14 MiB.');
  const ext = audioExtension(file.filename);
  const fd = await open(file.path, 'r');
  try { const b = Buffer.alloc(16); const {bytesRead} = await fd.read(b,0,b.length,0); if (!matchesAudioHeader(ext,b.subarray(0,bytesRead))) throw new BadRequestException('Nội dung file không khớp định dạng audio.'); }
  finally { await fd.close(); }
}
export function validateUploadFields(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Thông tin cuộc gọi không hợp lệ.');
  const b = body as Record<string, unknown>;
  function optional(key: string, max: number) { const v=b[key]; if (v === undefined) return undefined; if(typeof v !== 'string' || v.length > max || /[\x00-\x1f]/.test(v)) throw new BadRequestException('Thông tin cuộc gọi không hợp lệ.'); return v.trim(); }
  const raw = b.flows === undefined ? ['summary'] : typeof b.flows === 'string' ? b.flows.split(',') : b.flows;
  if (!Array.isArray(raw) || !raw.length || raw.length > 4 || raw.some(v=>typeof v !== 'string' || !['summary','quality','complaint','lead'].includes(v.trim()))) throw new BadRequestException('Chọn từ 1 đến 4 luồng phân tích hợp lệ.');
  return { customerName: optional('customerName', 200), phone: optional('phone', 40), flows: [...new Set(raw.map((v:string)=>v.trim()))] };
}
