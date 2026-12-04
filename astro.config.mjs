// @ts-check
import { defineConfig } from 'astro/config';
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync(new URL('./site.config.json', import.meta.url), 'utf8'));

// No GitHub Actions, SITE_URL e BASE_PATH vêm do actions/configure-pages.
// Com domínio próprio, BASE_PATH fica vazio e o site responde na raiz.
const site = process.env.SITE_URL || (cfg.dominio ? `https://${cfg.dominio}` : 'http://localhost:4321');
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site,
  base,
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
