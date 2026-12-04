// Rascunho automático no aparelho (IndexedDB): nada se perde se a aba fechar no meio do cadastro.
const BANCO = 'corretor-rascunhos';
let conexao;

function db() {
  conexao ??= new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('r');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
  return conexao;
}

async function op(modo, fn) {
  const d = await db();
  return new Promise((ok, erro) => {
    const t = d.transaction('r', modo);
    const req = fn(t.objectStore('r'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = () => erro(t.error);
  });
}

export const salvar = (chave, valor) => op('readwrite', (s) => s.put({ ...valor, quando: Date.now() }, chave)).catch(() => {});
export const ler = (chave) => op('readonly', (s) => s.get(chave)).catch(() => undefined);
export const apagar = (chave) => op('readwrite', (s) => s.delete(chave)).catch(() => {});
