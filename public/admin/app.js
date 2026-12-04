import * as cofre from './cofre.js';
import * as gh from './gh.js';
import * as fotos from './fotos.js';
import * as rascunho from './rascunho.js';

// ---------- utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const app = $('#app');
const brl = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const dinheiroTexto = (v) => (v == null ? '' : brl.format(v));
const soDigitos = (s) => String(s ?? '').replace(/\D/g, '');
const paraNumero = (s) => {
  const t = String(s ?? '').trim().replace(/\./g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const normalizar = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slugify = (s) =>
  String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\(exemplo\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'imovel';

function aviso(texto, tipo = 'ok', ms = 3500) {
  const el = document.createElement('div');
  el.className = `aviso aviso-${tipo}`;
  el.textContent = texto;
  $('#avisos').appendChild(el);
  setTimeout(() => el.remove(), ms);
}

function confirmar(texto, botao = 'Confirmar', perigo = false) {
  return new Promise((ok) => {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<div class="modal-caixa" role="alertdialog" aria-modal="true">
      <p>${esc(texto)}</p>
      <div class="modal-acoes"><button class="btn btn-sec" data-r="0">Cancelar</button>
      <button class="btn ${perigo ? 'btn-perigo' : 'btn-pri'}" data-r="1">${esc(botao)}</button></div></div>`;
    d.addEventListener('click', (e) => {
      const r = e.target.closest('[data-r]')?.dataset.r;
      if (r != null || e.target === d) { d.remove(); ok(r === '1'); }
    });
    document.body.appendChild(d);
  });
}

// Cobre a tela inteira enquanto um envio está em andamento: nenhum outro toque
// (salvar, excluir, voltar, abrir outro imóvel) acontece até o GitHub responder.
// Fica no <body>, então continua por cima mesmo se a rota mudar.
let cortina = null;
function ocupar(texto) {
  if (!cortina) {
    cortina = document.createElement('div');
    cortina.className = 'cortina';
    cortina.setAttribute('role', 'alertdialog');
    cortina.setAttribute('aria-modal', 'true');
    cortina.setAttribute('aria-live', 'polite');
    cortina.innerHTML = '<div class="cortina-caixa"><div class="girando" aria-hidden="true"></div><p></p><small>Não feche esta tela.</small></div>';
    document.body.appendChild(cortina);
    addEventListener('beforeunload', segurarSaida);
  }
  $('p', cortina).textContent = texto;
  document.activeElement?.blur?.();
}
function soltar() {
  cortina?.remove();
  cortina = null;
  removeEventListener('beforeunload', segurarSaida);
}
function segurarSaida(e) { e.preventDefault(); e.returnValue = ''; }

// ---------- estado ----------
const estado = {
  repo: null,        // { owner, repo, branch }
  opcoes: null,      // finalidades, tipos, status, caracteristicas
  cliente: null,     // API do GitHub
  imoveis: [],       // [{ caminho, sha, dados }]
  config: null,      // { sha, dados }
  carregado: false,
  publicando: JSON.parse(sessionStorage.getItem('corretor.publicando') || 'null'),
  filtro: { q: '', status: '' },
};

const rotulo = (lista, id) => lista.find((o) => o.id === id)?.rotulo ?? id;
const siteBase = new URL('../', location.href).href; // raiz do site publicado

function urlFotoSite(id, arquivo) { return `${siteBase}fotos/${id}/${arquivo}`; }
function urlFotoRaw(id, arquivo) { return estado.cliente.rawUrl(`public/fotos/${id}/${arquivo}`); }
// Foto recém-enviada ainda não está no site; o <img> tenta o site e cai para o GitHub.
window.__fotoFalhou = (img) => {
  if (img.dataset.raw && img.src !== img.dataset.raw) img.src = img.dataset.raw;
  else img.style.visibility = 'hidden'; // ainda subindo: mostra o fundo cinza em vez do ícone quebrado
};
const imgFoto = (id, arquivo, classe = '') =>
  `<img class="${classe}" src="${esc(urlFotoSite(id, arquivo))}" data-raw="${esc(urlFotoRaw(id, arquivo))}" onerror="__fotoFalhou(this)" alt="" loading="lazy">`;

// ---------- inicialização ----------
async function iniciar() {
  try {
    const [repo, opcoes] = await Promise.all([
      fetch('./repo.json', { cache: 'no-store' }).then((r) => r.json()),
      fetch('./opcoes.json', { cache: 'no-store' }).then((r) => r.json()),
    ]);
    estado.repo = repo;
    estado.opcoes = opcoes;
  } catch {
    app.innerHTML = `<div class="caixa"><h1>Sem conexão</h1><p>Não consegui abrir o painel. Confira a internet e recarregue.</p></div>`;
    return;
  }
  if (!estado.repo.owner) {
    app.innerHTML = `<div class="caixa"><h1>Painel ainda não configurado</h1><p>O site ainda não sabe em qual repositório gravar. Ele aprende isso sozinho quando é publicado pelo GitHub.</p></div>`;
    return;
  }
  const token = cofre.tokenDaSessao();
  if (token) return entrar(token);
  if (cofre.temCofre()) return telaPin();
  return telaConfigurar();
}

function entrar(token) {
  estado.cliente = gh.criar({ token, ...estado.repo });
  addEventListener('hashchange', rotear);
  rotear();
  if (estado.publicando) acompanhar(estado.publicando.sha);
}

// ---------- telas de acesso ----------
function telaConfigurar() {
  $('#sair').hidden = true;
  app.innerHTML = `
  <form class="caixa" id="f-config">
    <h1>Primeiro acesso</h1>
    <p>Cole a <b>chave de acesso</b> do GitHub (começa com <code>github_pat_</code>) e crie um PIN para entrar nas próximas vezes.</p>
    <label class="campo">Chave de acesso
      <textarea name="token" rows="3" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_..."></textarea></label>
    <label class="campo">Crie um PIN (4 a 8 números)
      <input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="new-password"></label>
    <label class="campo">Repita o PIN
      <input name="pin2" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="new-password"></label>
    <button class="btn btn-pri btn-largo" type="submit">Entrar</button>
    <p class="dica">A chave fica guardada criptografada só neste aparelho. Repositório: <b>${esc(estado.repo.owner)}/${esc(estado.repo.repo)}</b></p>
  </form>`;
  $('#f-config').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const token = String(f.get('token')).trim();
    if (f.get('pin') !== f.get('pin2')) return aviso('Os dois PINs não são iguais.', 'erro');
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Testando a chave…';
    try {
      await gh.criar({ token, ...estado.repo }).testar();
      await cofre.guardar(token, String(f.get('pin')));
      aviso('Tudo certo! Painel liberado.');
      entrar(token);
    } catch (err) {
      aviso(err.message, 'erro', 7000);
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });
}

function telaPin() {
  $('#sair').hidden = true;
  app.innerHTML = `
  <form class="caixa caixa-pin" id="f-pin">
    <h1>Área do corretor</h1>
    <label class="campo">Digite seu PIN
      <input name="pin" type="password" inputmode="numeric" maxlength="8" required autofocus autocomplete="current-password"></label>
    <button class="btn btn-pri btn-largo" type="submit">Entrar</button>
    <button class="btn-link" type="button" id="esqueci">Esqueci o PIN / trocar a chave</button>
  </form>`;
  $('#f-pin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      entrar(await cofre.abrir(new FormData(e.target).get('pin')));
    } catch (err) {
      aviso(err.message, 'erro');
      btn.disabled = false;
      e.target.pin.value = '';
    }
  });
  $('#esqueci').addEventListener('click', async () => {
    if (await confirmar('Isso apaga a chave guardada neste aparelho. Você vai precisar colar a chave de acesso de novo.', 'Apagar e configurar')) {
      cofre.esquecer();
      telaConfigurar();
    }
  });
}

$('#sair').addEventListener('click', () => { cofre.travar(); location.hash = ''; location.reload(); });

// ---------- rotas ----------
async function rotear() {
  $('#sair').hidden = false;
  const h = location.hash.replace(/^#\/?/, '');
  if (!estado.carregado) await recarregar();
  if (!estado.carregado) return;
  if (h === 'novo') return telaForm(null);
  if (h.startsWith('editar/')) return telaForm(decodeURIComponent(h.slice(7)));
  if (h.startsWith('duplicar/')) return telaForm(decodeURIComponent(h.slice(9)), true);
  if (h === 'dados') return telaDados();
  return telaLista();
}

async function recarregar() {
  app.innerHTML = `<div class="carregando">Carregando imóveis…</div>`;
  try {
    const { imoveis, config } = await estado.cliente.carregar();
    estado.imoveis = imoveis.sort((a, b) => String(b.dados.criado_em).localeCompare(String(a.dados.criado_em)));
    estado.config = config;
    estado.carregado = true;
  } catch (err) {
    app.innerHTML = `<div class="caixa"><h1>Não consegui carregar</h1><p>${esc(err.message)}</p>
      <button class="btn btn-pri" onclick="location.reload()">Tentar de novo</button></div>`;
    if (err.status === 401) { cofre.esquecer(); }
  }
}

// ---------- publicação ----------
function faixaPublicacao() {
  const p = estado.publicando;
  if (!p) return '';
  const textos = {
    fila: ['⏳', 'Salvo! Publicando no site…', 'Leva de 1 a 2 minutos.'],
    publicando: ['⏳', 'Salvo! Publicando no site…', 'Leva de 1 a 2 minutos.'],
    ok: ['✅', 'Publicado! Já está no site.', ''],
    erro: ['⚠️', 'Salvo, mas a publicação falhou.', 'Avise o Clóvis.'],
    desconhecido: ['✅', 'Salvo! O site atualiza em até 2 minutos.', ''],
  };
  const [ic, t, s] = textos[p.estado] ?? textos.fila;
  return `<div class="faixa-pub faixa-${p.estado}"><span>${ic}</span><div><b>${t}</b>${s ? `<small>${s}</small>` : ''}
    ${p.estado === 'ok' && p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">Ver no site →</a>` : ''}</div>
    ${['ok', 'erro', 'desconhecido'].includes(p.estado) ? '<button class="btn-link" id="fechar-pub">fechar</button>' : ''}</div>`;
}

function marcarPublicacao(sha, url) {
  estado.publicando = { sha, url, estado: 'fila', inicio: Date.now() };
  sessionStorage.setItem('corretor.publicando', JSON.stringify(estado.publicando));
  acompanhar(sha);
}

let timerPub;
async function acompanhar(sha) {
  clearTimeout(timerPub);
  const p = estado.publicando;
  if (!p || p.sha !== sha || ['ok', 'erro', 'desconhecido'].includes(p.estado)) return;
  const r = await estado.cliente.publicacao(sha);
  if (estado.publicando?.sha !== sha) return;
  p.estado = r.estado === 'desconhecido' && Date.now() - p.inicio < 150000 ? 'publicando' : r.estado;
  sessionStorage.setItem('corretor.publicando', JSON.stringify(p));
  const el = $('#pub');
  if (el) { el.innerHTML = faixaPublicacao(); ligarFaixa(); }
  if (!['ok', 'erro', 'desconhecido'].includes(p.estado) && Date.now() - p.inicio < 10 * 60000) timerPub = setTimeout(() => acompanhar(sha), 8000);
}
function ligarFaixa() {
  $('#fechar-pub')?.addEventListener('click', () => {
    estado.publicando = null; sessionStorage.removeItem('corretor.publicando'); $('#pub').innerHTML = '';
  });
}

// ---------- lista ----------
function telaLista() {
  const { opcoes } = estado;
  app.innerHTML = `
  <div id="pub">${faixaPublicacao()}</div>
  <a class="btn btn-pri btn-largo btn-novo" href="#/novo">＋ Novo imóvel</a>
  <div class="lista-filtros">
    <input type="search" id="q" placeholder="Buscar por título, bairro, código…" value="${esc(estado.filtro.q)}">
    <select id="st"><option value="">Todos (${estado.imoveis.length})</option>
      ${opcoes.status.map((s) => `<option value="${s.id}" ${estado.filtro.status === s.id ? 'selected' : ''}>${esc(s.rotulo)} (${estado.imoveis.filter((i) => i.dados.status === s.id).length})</option>`).join('')}
    </select>
  </div>
  <ul class="lista" id="lista"></ul>
  <div class="rodape-painel">
    <a class="btn btn-sec" href="#/dados">Meus dados e textos do site</a>
    <a class="btn btn-sec" href="${esc(siteBase)}" target="_blank" rel="noopener">Abrir o site</a>
    <button class="btn btn-sec" id="atualizar">Atualizar lista</button>
  </div>`;
  ligarFaixa();
  const desenhar = () => {
    const q = normalizar(estado.filtro.q);
    const itens = estado.imoveis.filter(({ dados: d }) => {
      if (estado.filtro.status && d.status !== estado.filtro.status) return false;
      if (!q) return true;
      return normalizar(`${d.titulo} ${d.bairro} ${d.cidade} ${d.codigo}`).includes(q);
    });
    $('#lista').innerHTML = itens.length ? itens.map(({ dados: d }) => `
      <li class="item st-${esc(d.status)}">
        <a class="item-foto" href="#/editar/${encodeURIComponent(d.id)}">${d.fotos?.[0] ? imgFoto(d.id, fotos.nomePequena(d.fotos[0])) : '<span>sem foto</span>'}</a>
        <div class="item-info">
          <a href="#/editar/${encodeURIComponent(d.id)}" class="item-titulo">${esc(d.titulo)}</a>
          <small>${esc([d.codigo && `Cód. ${d.codigo}`, d.bairro, rotulo(opcoes.tipos, d.tipo)].filter(Boolean).join(' · '))}</small>
          <small><span class="pilula">${esc(rotulo(opcoes.status, d.status))}</span> ${esc(rotulo(opcoes.finalidades, d.finalidade))} · ${d.preco == null ? 'Sob consulta' : 'R$ ' + dinheiroTexto(d.preco)}${d.destaque ? ' · ★' : ''}</small>
        </div>
        <details class="item-menu"><summary aria-label="Mais ações">⋯</summary><div>
          <a href="#/editar/${encodeURIComponent(d.id)}">Editar</a>
          <a href="${esc(siteBase)}imoveis/${esc(d.slug)}/" target="_blank" rel="noopener">Ver no site</a>
          <a href="#/duplicar/${encodeURIComponent(d.id)}">Duplicar</a>
          ${d.status !== 'vendido' ? `<button data-acao="vendido" data-id="${esc(d.id)}">Marcar como ${d.finalidade === 'aluguel' ? 'alugado' : 'vendido'}</button>` : `<button data-acao="disponivel" data-id="${esc(d.id)}">Voltar a disponível</button>`}
        </div></details>
      </li>`).join('') : `<li class="vazio">${estado.imoveis.length ? 'Nada encontrado com esse filtro.' : 'Nenhum imóvel ainda. Toque em “Novo imóvel”.'}</li>`;
  };
  desenhar();
  $('#q').addEventListener('input', (e) => { estado.filtro.q = e.target.value; desenhar(); });
  $('#st').addEventListener('change', (e) => { estado.filtro.status = e.target.value; desenhar(); });
  $('#atualizar').addEventListener('click', async () => { estado.carregado = false; await rotear(); });
  $('#lista').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-acao]');
    if (!b) return;
    const item = estado.imoveis.find((i) => i.dados.id === b.dataset.id);
    const dados = { ...item.dados, status: b.dataset.acao, atualizado_em: new Date().toISOString() };
    b.disabled = true;
    ocupar('Salvando…');
    try {
      const sha = await estado.cliente.commit(`Imóvel ${dados.codigo || dados.titulo}: ${rotulo(opcoes.status, dados.status)}`,
        [{ caminho: item.caminho, texto: JSON.stringify(dados, null, 2) + '\n' }], { [item.caminho]: item.sha });
      marcarPublicacao(sha, `${siteBase}imoveis/${dados.slug}/`);
      estado.carregado = false;
      await rotear();
      soltar();
    } catch (err) { soltar(); aviso(err.message, 'erro', 6000); b.disabled = false; }
  });
}

// ---------- formulário do imóvel ----------
function proximoCodigo() {
  const nums = estado.imoveis.map((i) => Number(String(i.dados.codigo || '').replace(/\D/g, ''))).filter((n) => n > 0);
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  return String(n).padStart(3, '0');
}

function vazio() {
  return {
    id: '', codigo: proximoCodigo(), slug: '', titulo: '', finalidade: 'venda', tipo: 'casa', status: 'disponivel',
    destaque: false, preco: null, condominio: null, iptu: null, cidade: estado.config?.dados?.cidade || '', bairro: '',
    quartos: null, suites: null, banheiros: null, vagas: null, area_construida: null, area_terreno: null,
    caracteristicas: [], descricao: '', fotos: [], video_url: '', criado_em: '', atualizado_em: '',
  };
}

async function telaForm(id, duplicar = false) {
  const { opcoes } = estado;
  const item = id ? estado.imoveis.find((i) => i.dados.id === id) : null;
  if (id && !item) { aviso('Imóvel não encontrado.', 'erro'); location.hash = ''; return; }
  const editando = item && !duplicar;
  let d = item ? structuredClone(item.dados) : vazio();
  if (duplicar) Object.assign(d, { id: '', slug: '', codigo: proximoCodigo(), fotos: [], titulo: d.titulo + ' (cópia)', criado_em: '', status: 'disponivel' });

  // fotos: { nome, existente } ou { nome, grande, pequena, url }
  let lista = (editando ? d.fotos : []).map((nome) => ({ nome, existente: true }));
  const removidas = [];
  const chaveRascunho = editando ? `editar:${d.id}` : 'novo';

  // recuperar rascunho
  const r = duplicar ? null : await rascunho.ler(chaveRascunho);
  const atualizado = editando ? Date.parse(d.atualizado_em) || 0 : 0;
  if (r && r.quando > atualizado && (await confirmar('Há um rascunho não salvo deste imóvel neste aparelho. Quer continuar de onde parou?', 'Recuperar rascunho'))) {
    d = { ...d, ...r.dados };
    lista = r.fotos.map((f) => (f.grande ? { ...f, url: URL.createObjectURL(f.pequena) } : f));
    removidas.push(...(r.removidas || []));
  } else if (r) await rascunho.apagar(chaveRascunho);

  const bairros = [...new Set(estado.imoveis.map((i) => i.dados.bairro).filter(Boolean))].sort();
  const cidades = [...new Set(estado.imoveis.map((i) => i.dados.cidade).filter(Boolean))].sort();
  const extras = d.caracteristicas.filter((c) => !opcoes.caracteristicas.includes(c));
  const sel = (nome, lst, valor) => `<select name="${nome}" required>${lst.map((o) => `<option value="${o.id}" ${o.id === valor ? 'selected' : ''}>${esc(o.rotulo)}</option>`).join('')}</select>`;
  const contador = (nome, rot) => `<div class="campo"><span>${rot}</span><div class="passo">
      <button type="button" data-passo="-1" data-alvo="${nome}" aria-label="menos">−</button>
      <input name="${nome}" inputmode="numeric" value="${d[nome] ?? ''}" placeholder="–">
      <button type="button" data-passo="1" data-alvo="${nome}" aria-label="mais">+</button></div></div>`;
  const dinheiro = (nome, rot, extra = '') => `<label class="campo">${rot}<div class="moeda"><span>R$</span>
      <input name="${nome}" inputmode="numeric" value="${dinheiroTexto(d[nome])}" placeholder="0" data-dinheiro ${extra}></div></label>`;

  app.innerHTML = `
  <form id="f-imovel" class="form" novalidate>
    <div class="form-topo">
      <a href="#/" class="btn-link">← Voltar</a>
      <h1>${editando ? 'Editar imóvel' : 'Novo imóvel'}</h1>
    </div>

    <details open class="bloco"><summary>Básico</summary><div class="bloco-in">
      <label class="campo">Título do anúncio *<input name="titulo" required maxlength="90" value="${esc(d.titulo)}" placeholder="Ex.: Casa com piscina no Bairro X"></label>
      <div class="dupla">
        <label class="campo">Finalidade *${sel('finalidade', opcoes.finalidades, d.finalidade)}</label>
        <label class="campo">Tipo *${sel('tipo', opcoes.tipos, d.tipo)}</label>
      </div>
      <div class="dupla">
        <label class="campo">Situação${sel('status', opcoes.status, d.status)}</label>
        <label class="campo">Código<input name="codigo" value="${esc(d.codigo)}" maxlength="12"></label>
      </div>
      <label class="check"><input type="checkbox" name="destaque" ${d.destaque ? 'checked' : ''}> Mostrar nos destaques da página inicial</label>
    </div></details>

    <details open class="bloco"><summary>Fotos <small id="n-fotos"></small></summary><div class="bloco-in">
      <div class="fotos-botoes">
        <label class="btn btn-sec">📷 Tirar foto<input type="file" accept="image/*" capture="environment" hidden id="cam"></label>
        <label class="btn btn-pri">🖼️ Escolher da galeria<input type="file" accept="image/*" multiple hidden id="gal"></label>
      </div>
      <div id="progresso" class="progresso" hidden><div></div><span></span></div>
      <p class="dica">A primeira foto é a capa. Use as setas para mudar a ordem.</p>
      <ul class="fotos" id="fotos"></ul>
    </div></details>

    <details open class="bloco"><summary>Valores</summary><div class="bloco-in">
      ${dinheiro('preco', 'Preço (venda) ou valor do aluguel', d.preco == null && editando ? 'disabled' : '')}
      <label class="check"><input type="checkbox" name="sob_consulta" ${d.preco == null && editando ? 'checked' : ''}> Valor sob consulta (não mostrar o preço)</label>
      <div class="dupla">${dinheiro('condominio', 'Condomínio /mês')}${dinheiro('iptu', 'IPTU /ano')}</div>
    </div></details>

    <details open class="bloco"><summary>Localização</summary><div class="bloco-in">
      <div class="dupla">
        <label class="campo">Bairro / condomínio<input name="bairro" list="l-bairros" value="${esc(d.bairro)}"></label>
        <label class="campo">Cidade<input name="cidade" list="l-cidades" value="${esc(d.cidade)}"></label>
      </div>
      <datalist id="l-bairros">${bairros.map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
      <datalist id="l-cidades">${cidades.map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
    </div></details>

    <details open class="bloco"><summary>Medidas e cômodos</summary><div class="bloco-in">
      <div class="quatro">${contador('quartos', 'Quartos')}${contador('suites', 'Suítes')}${contador('banheiros', 'Banheiros')}${contador('vagas', 'Vagas')}</div>
      <div class="dupla">
        <label class="campo">Área construída (m²)<input name="area_construida" inputmode="decimal" value="${d.area_construida ?? ''}"></label>
        <label class="campo">Área do terreno (m²)<input name="area_terreno" inputmode="decimal" value="${d.area_terreno ?? ''}"></label>
      </div>
    </div></details>

    <details class="bloco" ${d.caracteristicas.length ? 'open' : ''}><summary>Características <small id="n-carac"></small></summary><div class="bloco-in">
      <div class="chips-check" id="caracs">
        ${[...opcoes.caracteristicas, ...extras].map((c) => `<label><input type="checkbox" name="carac" value="${esc(c)}" ${d.caracteristicas.includes(c) ? 'checked' : ''}><span>${esc(c)}</span></label>`).join('')}
      </div>
      <div class="add-carac"><input id="nova-carac" placeholder="Outra característica…"><button type="button" class="btn btn-sec" id="add-carac">Adicionar</button></div>
    </div></details>

    <details open class="bloco"><summary>Descrição</summary><div class="bloco-in">
      <label class="campo">Conte sobre o imóvel<textarea name="descricao" rows="7" placeholder="Ambientes, acabamento, posição do sol, o que tem por perto…">${esc(d.descricao)}</textarea></label>
      <label class="campo">Link de vídeo (YouTube, opcional)<input name="video_url" type="url" inputmode="url" value="${esc(d.video_url)}" placeholder="https://youtube.com/..."></label>
    </div></details>

    <div class="barra-salvar">
      ${editando ? '<button type="button" class="btn btn-perigo" id="excluir">Excluir</button>' : ''}
      <button type="submit" class="btn btn-pri" id="salvar">Salvar e publicar</button>
    </div>
  </form>`;

  const form = $('#f-imovel');
  const desenharFotos = () => {
    $('#n-fotos').textContent = lista.length ? `(${lista.length})` : '';
    $('#fotos').innerHTML = lista.map((f, i) => `
      <li>
        ${f.existente ? imgFoto(d.id, fotos.nomePequena(f.nome)) : `<img src="${f.url}" alt="">`}
        ${i === 0 ? '<span class="capa">Capa</span>' : `<span class="num">${i + 1}</span>`}
        <div class="foto-acoes">
          <button type="button" data-f="esq" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Mover para trás">◀</button>
          ${i ? `<button type="button" data-f="capa" data-i="${i}" aria-label="Usar como capa">★</button>` : ''}
          <button type="button" data-f="dir" data-i="${i}" ${i === lista.length - 1 ? 'disabled' : ''} aria-label="Mover para frente">▶</button>
          <button type="button" data-f="del" data-i="${i}" class="del" aria-label="Remover foto">✕</button>
        </div>
      </li>`).join('');
  };
  desenharFotos();

  const contarCarac = () => { const n = $$('input[name=carac]:checked', form).length; $('#n-carac').textContent = n ? `(${n})` : ''; };
  contarCarac();

  // ---- coleta dos dados do formulário ----
  const coletar = () => {
    const f = new FormData(form);
    const txt = (k) => String(f.get(k) ?? '').trim();
    const dinheiroDe = (k) => (soDigitos(f.get(k)) ? Number(soDigitos(f.get(k))) : null);
    const int = (k) => (soDigitos(f.get(k)) ? Number(soDigitos(f.get(k))) : null);
    return {
      ...d,
      titulo: txt('titulo'), finalidade: txt('finalidade'), tipo: txt('tipo'), status: txt('status'), codigo: txt('codigo'),
      destaque: f.get('destaque') === 'on',
      preco: form.sob_consulta.checked ? null : dinheiroDe('preco'),
      condominio: dinheiroDe('condominio'), iptu: dinheiroDe('iptu'),
      bairro: txt('bairro'), cidade: txt('cidade'),
      quartos: int('quartos'), suites: int('suites'), banheiros: int('banheiros'), vagas: int('vagas'),
      area_construida: paraNumero(f.get('area_construida')), area_terreno: paraNumero(f.get('area_terreno')),
      caracteristicas: f.getAll('carac').map(String),
      descricao: txt('descricao'), video_url: txt('video_url'),
    };
  };

  let timerRascunho;
  let encerrado = false; // depois de salvar/excluir, não grava mais rascunho
  const guardarRascunho = () => {
    clearTimeout(timerRascunho);
    if (encerrado) return;
    timerRascunho = setTimeout(() => {
      if (encerrado || !document.body.contains(form)) return;
      rascunho.salvar(chaveRascunho, {
        dados: coletar(),
        fotos: lista.map(({ nome, existente, grande, pequena }) => ({ nome, existente, grande, pequena })),
        removidas,
      });
    }, 600);
  };
  form.addEventListener('input', guardarRascunho);
  form.addEventListener('change', guardarRascunho);

  // ---- máscaras e contadores ----
  form.addEventListener('input', (e) => {
    if (e.target.matches('[data-dinheiro]')) {
      const v = soDigitos(e.target.value);
      e.target.value = v ? brl.format(Number(v)) : '';
    }
    if (e.target.name === 'carac') contarCarac();
  });
  form.sob_consulta.addEventListener('change', (e) => { form.preco.disabled = e.target.checked; });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-passo]');
    if (!b) return;
    const inp = form[b.dataset.alvo];
    const n = Math.max(0, (Number(soDigitos(inp.value)) || 0) + Number(b.dataset.passo));
    inp.value = n || '';
    guardarRascunho();
  });
  $('#add-carac').addEventListener('click', () => {
    const v = $('#nova-carac').value.trim();
    if (!v) return;
    const lbl = document.createElement('label');
    lbl.innerHTML = `<input type="checkbox" name="carac" value="${esc(v)}" checked><span>${esc(v)}</span>`;
    $('#caracs').appendChild(lbl);
    $('#nova-carac').value = '';
    contarCarac(); guardarRascunho();
  });

  // ---- fotos ----
  const receber = async (arquivos) => {
    arquivos = [...arquivos].filter((a) => a.type.startsWith('image/') || /\.(heic|heif)$/i.test(a.name));
    if (!arquivos.length) return;
    const prog = $('#progresso');
    prog.hidden = false;
    let i = 0;
    for (const a of arquivos) {
      prog.querySelector('span').textContent = `Preparando foto ${++i} de ${arquivos.length}…`;
      prog.querySelector('div').style.width = `${(i / arquivos.length) * 100}%`;
      try {
        const p = await fotos.processar(a);
        lista.push({ ...p, url: URL.createObjectURL(p.pequena) });
        desenharFotos();
      } catch {
        aviso(`Não consegui abrir a foto “${a.name}”. Tente outra.`, 'erro', 5000);
      }
    }
    prog.hidden = true;
    guardarRascunho();
  };
  $('#cam').addEventListener('change', (e) => { receber(e.target.files); e.target.value = ''; });
  $('#gal').addEventListener('change', (e) => { receber(e.target.files); e.target.value = ''; });
  $('#fotos').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-f]');
    if (!b) return;
    const i = Number(b.dataset.i);
    const troca = (a, c) => { [lista[a], lista[c]] = [lista[c], lista[a]]; };
    if (b.dataset.f === 'esq' && i > 0) troca(i, i - 1);
    if (b.dataset.f === 'dir' && i < lista.length - 1) troca(i, i + 1);
    if (b.dataset.f === 'capa') lista.unshift(...lista.splice(i, 1));
    if (b.dataset.f === 'del') {
      if (!(await confirmar('Remover esta foto do imóvel?', 'Remover', true))) return;
      const [f] = lista.splice(i, 1);
      if (f.existente) removidas.push(f.nome);
    }
    desenharFotos();
    guardarRascunho();
  });

  // ---- salvar ----
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const novo = coletar();
    const faltando = [];
    if (novo.titulo.length < 3) faltando.push('título');
    if (!lista.length) faltando.push('pelo menos uma foto');
    if (faltando.length) return aviso(`Falta preencher: ${faltando.join(', ')}.`, 'erro', 5000);
    if (!form.sob_consulta.checked && novo.preco == null &&
        !(await confirmar('O preço ficou em branco. Publicar como “Valor sob consulta”?', 'Publicar assim'))) return;

    const agora = new Date().toISOString();
    if (!editando) {
      const usados = new Set(estado.imoveis.flatMap((i) => [i.dados.id, i.dados.slug]));
      let base = slugify(novo.titulo);
      if (novo.codigo) base = `${base}-${slugify(novo.codigo)}`;
      let s = base, n = 2;
      while (usados.has(s)) s = `${base}-${n++}`;
      novo.id = novo.slug = s;
      novo.criado_em = agora;
    }
    novo.atualizado_em = agora;
    novo.fotos = lista.map((f) => f.nome);

    const caminho = editando ? item.caminho : `src/content/imoveis/${novo.id}.json`;
    const pasta = `public/fotos/${novo.id}`;
    const arquivos = [
      ...lista.filter((f) => !f.existente).flatMap((f) => [
        { caminho: `${pasta}/${f.nome}`, blob: f.grande },
        { caminho: `${pasta}/${fotos.nomePequena(f.nome)}`, blob: f.pequena },
      ]),
      ...removidas.flatMap((nome) => [{ caminho: `${pasta}/${nome}`, apagar: true }, { caminho: `${pasta}/${fotos.nomePequena(nome)}`, apagar: true }]),
      { caminho, texto: JSON.stringify(novo, null, 2) + '\n' },
    ];

    const btn = $('#salvar');
    btn.disabled = true;
    btn.textContent = 'Enviando…';
    ocupar('Salvando o imóvel…');
    try {
      const sha = await estado.cliente.commit(
        `${editando ? 'Atualiza' : 'Novo'} imóvel: ${novo.titulo}`,
        arquivos,
        { [caminho]: editando ? item.sha : null },
        (feito, total) => { btn.textContent = `Enviando fotos ${feito}/${total}…`; ocupar(`Enviando fotos ${feito} de ${total}…`); },
      );
      encerrado = true;
      clearTimeout(timerRascunho);
      await rascunho.apagar(chaveRascunho);
      lista.forEach((f) => f.url && URL.revokeObjectURL(f.url));
      marcarPublicacao(sha, `${siteBase}imoveis/${novo.slug}/`);
      aviso('Salvo!');
      estado.carregado = false;
      location.hash = '#/';
      soltar();
    } catch (err) {
      soltar();
      aviso(err.message, 'erro', 8000);
      btn.disabled = false;
      btn.textContent = 'Salvar e publicar';
    }
  });

  // ---- excluir ----
  $('#excluir')?.addEventListener('click', async () => {
    if (!(await confirmar(`Excluir “${d.titulo}” do site? As fotos também serão apagadas. Se ele só foi vendido, prefira marcar como vendido.`, 'Excluir de vez', true))) return;
    const b = $('#excluir');
    b.disabled = true;
    ocupar('Excluindo o imóvel…');
    try {
      const sha = await estado.cliente.commit(`Exclui imóvel: ${d.titulo}`,
        [{ caminho: item.caminho, apagar: true }, { pasta: `public/fotos/${d.id}`, apagar: true }], { [item.caminho]: item.sha });
      encerrado = true;
      clearTimeout(timerRascunho);
      await rascunho.apagar(chaveRascunho);
      marcarPublicacao(sha, null);
      aviso('Imóvel excluído.');
      estado.carregado = false;
      location.hash = '#/';
      soltar();
    } catch (err) { soltar(); aviso(err.message, 'erro', 8000); b.disabled = false; }
  });
}

// ---------- meus dados ----------
function telaDados() {
  const c = estado.config?.dados ?? {};
  const campo = (k, rot, tipo = 'text', extra = '') => `<label class="campo">${rot}<input name="${k}" type="${tipo}" value="${esc(c[k])}" ${extra}></label>`;
  const area = (k, rot, linhas = 3) => `<label class="campo">${rot}<textarea name="${k}" rows="${linhas}">${esc(c[k])}</textarea></label>`;
  const imagens = { foto: 'Sua foto (seção Sobre)', hero_foto: 'Foto grande do topo do site', regiao_foto: 'Foto da seção da região' };
  const novas = {};
  app.innerHTML = `
  <form id="f-dados" class="form">
    <div class="form-topo"><a href="#/" class="btn-link">← Voltar</a><h1>Meus dados</h1></div>
    <details open class="bloco"><summary>Contato</summary><div class="bloco-in">
      <div class="dupla">${campo('nome', 'Nome curto (aparece nas mensagens)')}${campo('nome_completo', 'Nome completo')}</div>
      <div class="dupla">${campo('creci', 'CRECI')}${campo('whatsapp', 'WhatsApp com DDI e DDD (ex.: 5583999999999)', 'tel', 'inputmode="numeric"')}</div>
      ${campo('email', 'E-mail', 'email')}
      <div class="dupla">${campo('cidade', 'Cidade')}${campo('uf', 'Estado (UF)', 'text', 'maxlength="2"')}</div>
      <div class="dupla">${campo('instagram', 'Link do Instagram', 'url')}${campo('facebook', 'Link do Facebook', 'url')}</div>
      ${area('mensagem_whatsapp', 'Mensagem pronta do botão de WhatsApp ({nome} vira seu nome)', 2)}
    </div></details>
    <details class="bloco"><summary>Textos do site</summary><div class="bloco-in">
      ${campo('hero_titulo', 'Título do topo')}${campo('hero_destaque', 'Continuação do título (em destaque)')}
      ${area('hero_subtitulo', 'Frase abaixo do título')}
      ${campo('regiao_titulo', 'Título da seção da região')}${area('regiao_texto', 'Texto da região', 4)}
      ${campo('sobre_titulo', 'Título da seção Sobre')}${area('sobre_texto', 'Texto sobre você', 5)}
    </div></details>
    <details class="bloco"><summary>Fotos do site</summary><div class="bloco-in">
      ${Object.entries(imagens).map(([k, rot]) => `<div class="campo"><span>${rot}</span>
        <div class="foto-site"><img id="prev-${k}" src="${c[k] ? esc(siteBase + c[k].replace(/^\//, '')) : ''}" alt="" ${c[k] ? '' : 'hidden'}>
        <label class="btn btn-sec">Trocar foto<input type="file" accept="image/*" hidden data-img="${k}"></label></div></div>`).join('')}
    </div></details>
    <div class="barra-salvar"><button type="submit" class="btn btn-pri" id="salvar">Salvar e publicar</button></div>
  </form>`;
  $$('input[data-img]').forEach((inp) => inp.addEventListener('change', async () => {
    const a = inp.files[0];
    if (!a) return;
    try {
      const p = await fotos.processar(a);
      novas[inp.dataset.img] = p;
      const img = $(`#prev-${inp.dataset.img}`);
      img.src = URL.createObjectURL(p.pequena); img.hidden = false;
    } catch { aviso('Não consegui abrir essa foto.', 'erro'); }
  }));
  $('#f-dados').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const dados = { ...c };
    for (const [k, v] of f) if (typeof v === 'string') dados[k] = v.trim();
    dados.whatsapp = soDigitos(dados.whatsapp);
    if (dados.whatsapp.length < 12) return aviso('Confira o WhatsApp: precisa do 55 e do DDD, só números.', 'erro', 6000);
    const arquivos = [];
    for (const [k, p] of Object.entries(novas)) {
      const nome = `${k.replace('_foto', '')}-${p.nome}`;
      arquivos.push({ caminho: `public/img/${nome}`, blob: p.grande });
      if (c[k] && c[k].startsWith('/img/') && !/\/(hero|regiao)\.webp$/.test(c[k])) arquivos.push({ caminho: `public${c[k]}`, apagar: true });
      dados[k] = `/img/${nome}`;
    }
    arquivos.push({ caminho: 'site.config.json', texto: JSON.stringify(dados, null, 2) + '\n' });
    const btn = $('#salvar');
    btn.disabled = true; btn.textContent = 'Enviando…';
    ocupar('Salvando seus dados…');
    try {
      const sha = await estado.cliente.commit('Atualiza dados do corretor', arquivos, { 'site.config.json': estado.config?.sha ?? null });
      marcarPublicacao(sha, siteBase);
      aviso('Salvo!');
      estado.carregado = false;
      location.hash = '#/';
      soltar();
    } catch (err) { soltar(); aviso(err.message, 'erro', 8000); btn.disabled = false; btn.textContent = 'Salvar e publicar'; }
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
iniciar();
