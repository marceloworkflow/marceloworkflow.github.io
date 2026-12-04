import type { APIRoute, GetStaticPaths } from 'astro';
import sharp from 'sharp';
import path from 'node:path';
import { imoveisPublicos } from '../../lib/util';

// Imagem de prévia (WhatsApp, Facebook) em JPEG 1200×630, feita da capa de cada imóvel.
export const getStaticPaths: GetStaticPaths = async () =>
  (await imoveisPublicos()).filter((i) => i.fotos.length).map((im) => ({ params: { id: im.id }, props: { capa: im.fotos[0] } }));

export const GET: APIRoute = async ({ params, props }) => {
  const arquivo = path.join(process.cwd(), 'public', 'fotos', params.id!, props.capa as string);
  const jpg = await sharp(arquivo).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
