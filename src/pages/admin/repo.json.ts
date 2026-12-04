import type { APIRoute } from 'astro';
import cfg from '../../../site.config.json';

// O painel descobre sozinho em qual repositório gravar.
// No GitHub Actions vem de GITHUB_REPOSITORY; fora dele, de site.config.json → "repositorio".
export const GET: APIRoute = () => {
  const repo = process.env.GITHUB_REPOSITORY || cfg.repositorio || '';
  const [owner = '', name = ''] = repo.split('/');
  const branch = process.env.GITHUB_REF_NAME || 'main';
  return new Response(JSON.stringify({ owner, repo: name, branch }), { headers: { 'Content-Type': 'application/json' } });
};
