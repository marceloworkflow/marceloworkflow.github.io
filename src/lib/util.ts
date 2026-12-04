import cfg from '../../site.config.json';
import opcoes from '../data/opcoes.json';
import { getCollection } from 'astro:content';
import type { Imovel } from '../content.config';

export { cfg, opcoes };

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Caminho interno respeitando o base do GitHub Pages. */
export const url = (p = '/') => BASE + (p.startsWith('/') ? p : '/' + p);

export const urlAbsoluta = (site: URL | undefined, p: string) =>
  new URL(url(p), site ?? 'http://localhost:4321').toString();

export const foto = (im: Pick<Imovel, 'id'>, arquivo: string) => url(`/fotos/${im.id}/${arquivo}`);
export const fotoP = (im: Pick<Imovel, 'id'>, arquivo: string) =>
  foto(im, arquivo.replace(/\.(\w+)$/, '-p.$1'));

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const dinheiro = (v: number | null | undefined) => (v == null ? '' : brl.format(v));

export function precoTexto(im: Imovel) {
  if (im.preco == null) return 'Valor sob consulta';
  const v = dinheiro(im.preco);
  if (im.finalidade === 'aluguel') return `${v} /mês`;
  if (im.finalidade === 'temporada') return `${v} /diária`;
  return v;
}

const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const m2 = (v: number | null | undefined) => (v == null ? '' : `${num.format(v)} m²`);

export const rotulo = (lista: { id: string; rotulo: string }[], id: string) =>
  lista.find((o) => o.id === id)?.rotulo ?? id;
export const selo = (id: string) => opcoes.finalidades.find((f) => f.id === id)?.selo ?? id;

export const local = (im: Imovel) => [im.bairro, im.cidade].filter(Boolean).join(' · ');

export function whatsapp(texto?: string) {
  const msg = texto ?? cfg.mensagem_whatsapp.replace('{nome}', cfg.nome);
  return `https://wa.me/${cfg.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;
}

export function telefoneBonito() {
  const d = cfg.whatsapp.replace(/\D/g, '').replace(/^55/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return cfg.whatsapp;
}

const ordemStatus: Record<string, number> = { disponivel: 0, reservado: 1, vendido: 2 };

/** Imóveis publicados (sem os ocultos), disponíveis primeiro, depois os mais novos. */
export async function imoveisPublicos(): Promise<Imovel[]> {
  const todos = (await getCollection('imoveis')).map((e) => e.data);
  return todos
    .filter((i) => i.status !== 'oculto')
    .sort(
      (a, b) =>
        (ordemStatus[a.status] ?? 9) - (ordemStatus[b.status] ?? 9) ||
        Number(b.destaque) - Number(a.destaque) ||
        b.criado_em.localeCompare(a.criado_em),
    );
}

export function resumo(im: Imovel) {
  const p: string[] = [];
  if (im.quartos) p.push(`${im.quartos} ${im.quartos === 1 ? 'quarto' : 'quartos'}`);
  if (im.banheiros) p.push(`${im.banheiros} ${im.banheiros === 1 ? 'banheiro' : 'banheiros'}`);
  if (im.vagas) p.push(`${im.vagas} ${im.vagas === 1 ? 'vaga' : 'vagas'}`);
  const area = im.area_construida ?? im.area_terreno;
  if (area) p.push(m2(area));
  return p;
}
