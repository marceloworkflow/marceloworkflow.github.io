// Guarda o token do GitHub criptografado no aparelho, destravado por um PIN.
// AES-GCM 256 com chave derivada do PIN por PBKDF2 (SHA-256, 310 mil iterações).
const CHAVE = 'corretor.cofre.v1';
const SESSAO = 'corretor.token';
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derivar(pin, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export const temCofre = () => !!localStorage.getItem(CHAVE);
export const tokenDaSessao = () => sessionStorage.getItem(SESSAO);

export async function guardar(token, pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const chave = await derivar(pin, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, enc.encode(token));
  localStorage.setItem(CHAVE, JSON.stringify({ salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
  sessionStorage.setItem(SESSAO, token);
}

export async function abrir(pin) {
  const espera = Number(localStorage.getItem(CHAVE + '.espera') || 0);
  if (Date.now() < espera) {
    throw new Error(`Muitas tentativas. Espere ${Math.ceil((espera - Date.now()) / 1000)} segundos.`);
  }
  const { salt, iv, ct } = JSON.parse(localStorage.getItem(CHAVE));
  try {
    const chave = await derivar(pin, deB64(salt));
    const token = dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, chave, deB64(ct)));
    localStorage.removeItem(CHAVE + '.erros');
    sessionStorage.setItem(SESSAO, token);
    return token;
  } catch {
    const erros = Number(localStorage.getItem(CHAVE + '.erros') || 0) + 1;
    localStorage.setItem(CHAVE + '.erros', String(erros));
    if (erros >= 5) localStorage.setItem(CHAVE + '.espera', String(Date.now() + 30000 * (erros - 4)));
    throw new Error('PIN incorreto.');
  }
}

export function travar() {
  sessionStorage.removeItem(SESSAO);
}

export function esquecer() {
  sessionStorage.removeItem(SESSAO);
  for (const k of [CHAVE, CHAVE + '.erros', CHAVE + '.espera']) localStorage.removeItem(k);
}
