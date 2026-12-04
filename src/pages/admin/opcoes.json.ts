import type { APIRoute } from 'astro';
import opcoes from '../../data/opcoes.json';
export const GET: APIRoute = () => new Response(JSON.stringify(opcoes), { headers: { 'Content-Type': 'application/json' } });
