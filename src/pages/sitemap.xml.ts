import type { APIRoute } from 'astro';
import { imoveisPublicos, url } from '../lib/util';

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL('http://localhost:4321');
  const abs = (p: string) => new URL(url(p), base).toString();
  const imoveis = await imoveisPublicos();
  const linhas = [
    `<url><loc>${abs('/')}</loc></url>`,
    `<url><loc>${abs('/imoveis/')}</loc></url>`,
    ...imoveis.map((i) => `<url><loc>${abs(`/imoveis/${i.slug}/`)}</loc><lastmod>${i.atualizado_em.slice(0, 10)}</lastmod></url>`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${linhas.join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
};
