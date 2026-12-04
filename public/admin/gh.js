// Acesso ao repositório pela API do GitHub. Cada salvamento vira UM commit,
// com o JSON e as fotos juntos, e dispara uma única publicação do site.
const API = 'https://api.github.com';

export class ErroGitHub extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}
export class Conflito extends Error {}

export function criar({ token, owner, repo, branch }) {
  const R = `/repos/${owner}/${repo}`;

  async function api(caminho, opcoes = {}) {
    let r;
    try {
      r = await fetch(API + caminho, {
        ...opcoes,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new ErroGitHub('Sem conexão com a internet. Confira o sinal e tente de novo.', 0);
    }
    if (!r.ok) {
      let msg = '';
      try { msg = (await r.json()).message; } catch {}
      if (r.status === 401) msg = 'A chave de acesso expirou ou foi apagada. Gere uma nova e configure de novo.';
      else if (r.status === 403 && /rate limit/i.test(msg)) msg = 'Limite de uso do GitHub atingido. Tente de novo em alguns minutos.';
      else if (r.status === 403 || r.status === 404) msg = msg || 'A chave de acesso não tem permissão para este repositório.';
      throw new ErroGitHub(msg || `Erro ${r.status} do GitHub`, r.status);
    }
    return r.status === 204 ? null : r.json();
  }

  async function graphql(query, variables) {
    const r = await api('/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) });
    if (r.errors?.length) throw new ErroGitHub(r.errors[0].message, 400);
    return r.data;
  }

  /** Confere se a chave funciona e pode gravar. */
  async function testar() {
    const info = await api(R);
    if (!info.permissions?.push) throw new ErroGitHub('A chave funciona, mas não tem permissão de escrita (Contents: Read and write).', 403);
    return info;
  }

  /** Lê todos os imóveis e o site.config.json numa chamada só. */
  async function carregar() {
    const q = `query($o:String!,$r:String!,$pasta:String!,$cfg:String!){
      repository(owner:$o,name:$r){
        pasta:object(expression:$pasta){ ... on Tree { entries { name oid object { ... on Blob { text } } } } }
        cfg:object(expression:$cfg){ ... on Blob { oid text } }
      }}`;
    const d = await graphql(q, { o: owner, r: repo, pasta: `${branch}:src/content/imoveis`, cfg: `${branch}:site.config.json` });
    const entradas = d.repository?.pasta?.entries ?? [];
    const imoveis = [];
    for (const e of entradas) {
      if (!e.name.endsWith('.json') || !e.object?.text) continue;
      try {
        imoveis.push({ caminho: `src/content/imoveis/${e.name}`, sha: e.oid, dados: JSON.parse(e.object.text) });
      } catch { /* arquivo inválido: ignora na lista */ }
    }
    const cfg = d.repository?.cfg;
    return { imoveis, config: cfg ? { sha: cfg.oid, dados: JSON.parse(cfg.text) } : null };
  }

  async function shaAtual(caminho, ref) {
    try {
      const r = await api(`${R}/contents/${encodeURI(caminho)}?ref=${ref}`);
      return Array.isArray(r) ? r.map((x) => x.path) : r.sha;
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  const paraBase64 = (blob) =>
    new Promise((ok, erro) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result).split(',')[1]);
      fr.onerror = () => erro(fr.error);
      fr.readAsDataURL(blob);
    });

  /**
   * Grava várias mudanças num commit.
   * arquivos: [{ caminho, texto }] | [{ caminho, blob }] | [{ caminho, apagar: true }] | [{ pasta, apagar: true }]
   * esperado: { [caminho]: sha | null } para detectar edição feita em outro aparelho.
   */
  async function commit(mensagem, arquivos, esperado = {}, aoProgresso = () => {}) {
    // 1. fotos viram blobs (uma vez só, reaproveitadas se for preciso tentar de novo)
    const blobs = arquivos.filter((a) => a.blob);
    let feitos = 0;
    for (const a of blobs) {
      if (!a.sha) {
        const r = await api(`${R}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: await paraBase64(a.blob), encoding: 'base64' }) });
        a.sha = r.sha;
      }
      aoProgresso(++feitos, blobs.length);
    }

    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const ref = await api(`${R}/git/ref/heads/${branch}`);
      const head = ref.object.sha;
      const commitAtual = await api(`${R}/git/commits/${head}`);

      for (const [caminho, sha] of Object.entries(esperado)) {
        const agora = await shaAtual(caminho, head);
        if ((agora ?? null) !== (sha ?? null)) {
          throw new Conflito('Este imóvel foi alterado em outro aparelho. Recarregue a lista e refaça a mudança.');
        }
      }

      const arvore = [];
      for (const a of arquivos) {
        if (a.pasta && a.apagar) {
          const lista = await shaAtual(a.pasta, head);
          if (Array.isArray(lista)) for (const p of lista) arvore.push({ path: p, mode: '100644', type: 'blob', sha: null });
        } else if (a.apagar) {
          if (await shaAtual(a.caminho, head)) arvore.push({ path: a.caminho, mode: '100644', type: 'blob', sha: null });
        } else if (a.blob) {
          arvore.push({ path: a.caminho, mode: '100644', type: 'blob', sha: a.sha });
        } else {
          arvore.push({ path: a.caminho, mode: '100644', type: 'blob', content: a.texto });
        }
      }
      if (!arvore.length) return head;

      const tree = await api(`${R}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: commitAtual.tree.sha, tree: arvore }) });
      const novo = await api(`${R}/git/commits`, { method: 'POST', body: JSON.stringify({ message: mensagem, tree: tree.sha, parents: [head] }) });
      try {
        await api(`${R}/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: novo.sha, force: false }) });
        return novo.sha;
      } catch (e) {
        if (e.status !== 422) throw e; // 422 = outro commit entrou no meio; tenta de novo por cima dele
      }
    }
    throw new ErroGitHub('Não consegui gravar agora. Tente de novo em instantes.', 409);
  }

  /** Situação da publicação disparada por um commit: 'fila' | 'publicando' | 'ok' | 'erro' | 'desconhecido'. */
  async function publicacao(sha) {
    try {
      const r = await api(`${R}/actions/runs?head_sha=${sha}&per_page=5`);
      const run = r.workflow_runs?.[0];
      if (!run) return { estado: 'fila' };
      if (run.status !== 'completed') return { estado: run.status === 'queued' ? 'fila' : 'publicando', link: run.html_url };
      return { estado: run.conclusion === 'success' ? 'ok' : 'erro', link: run.html_url };
    } catch {
      return { estado: 'desconhecido' };
    }
  }

  const rawUrl = (caminho) => `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${caminho}`;

  return { testar, carregar, commit, publicacao, rawUrl };
}
