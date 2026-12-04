import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import opcoes from './data/opcoes.json';

const ids = (lista: { id: string }[]) => lista.map((o) => o.id) as [string, ...string[]];
const numero = z.number().nonnegative().nullable().optional().default(null);

export const imovelSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  codigo: z.string().default(''),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  titulo: z.string().min(3),
  finalidade: z.enum(ids(opcoes.finalidades)),
  tipo: z.enum(ids(opcoes.tipos)),
  status: z.enum(ids(opcoes.status)).default('disponivel'),
  destaque: z.boolean().default(false),
  preco: numero,
  condominio: numero,
  iptu: numero,
  cidade: z.string().default(''),
  bairro: z.string().default(''),
  quartos: numero,
  suites: numero,
  banheiros: numero,
  vagas: numero,
  area_construida: numero,
  area_terreno: numero,
  caracteristicas: z.array(z.string()).default([]),
  descricao: z.string().default(''),
  fotos: z.array(z.string()).default([]),
  video_url: z.string().default(''),
  criado_em: z.string(),
  atualizado_em: z.string(),
});

export type Imovel = z.infer<typeof imovelSchema>;

export const collections = {
  imoveis: defineCollection({
    loader: glob({ pattern: '*.json', base: './src/content/imoveis' }),
    schema: imovelSchema,
  }),
};
