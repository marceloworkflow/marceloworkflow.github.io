import type { APIRoute } from 'astro';
import { url } from '../lib/util';
export const GET: APIRoute = ({ site }) => {
  const sm = new URL(url('/sitemap.xml'), site ?? 'http://localhost:4321').toString();
  return new Response(`User-agent: *\nDisallow: ${url('/admin/')}\nSitemap: ${sm}\n`);
};
