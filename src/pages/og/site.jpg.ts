import type { APIRoute } from 'astro';
import sharp from 'sharp';
import path from 'node:path';
import cfg from '../../../site.config.json';

// Prévia das páginas gerais, feita da foto do topo do site (que o corretor troca pelo painel).
export const GET: APIRoute = async () => {
  const arquivo = path.join(process.cwd(), 'public', (cfg.hero_foto || '/img/hero.webp').replace(/^\//, ''));
  const jpg = await sharp(arquivo).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
