// Reduz as fotos no próprio celular antes de enviar:
// grande = lado maior 1600 px, pequena = 600 px. WebP quando o navegador sabe gerar, senão JPEG.
const GRANDE = 1600;
const PEQUENA = 600;

async function abrirImagem(arquivo) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch { /* cai para o <img> */ }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function paraBlob(canvas, tipo, qualidade) {
  return new Promise((ok) => canvas.toBlob(ok, tipo, qualidade));
}

async function reduzir(img, lado, qualidade) {
  const w0 = img.width || img.naturalWidth;
  const h0 = img.height || img.naturalHeight;
  const esc = Math.min(1, lado / Math.max(w0, h0));
  const w = Math.round(w0 * esc);
  const h = Math.round(h0 * esc);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  let blob = await paraBlob(c, 'image/webp', qualidade);
  if (!blob || blob.type !== 'image/webp') blob = await paraBlob(c, 'image/jpeg', qualidade + 0.02);
  c.width = c.height = 0;
  return blob;
}

const aleatorio = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

/** @returns {Promise<{nome:string, grande:Blob, pequena:Blob}>} */
export async function processar(arquivo) {
  const img = await abrirImagem(arquivo);
  try {
    const grande = await reduzir(img, GRANDE, 0.8);
    const pequena = await reduzir(img, PEQUENA, 0.74);
    const ext = grande.type === 'image/webp' ? 'webp' : 'jpg';
    return { nome: `${aleatorio()}.${ext}`, grande, pequena };
  } finally {
    img.close?.();
  }
}

export const nomePequena = (nome) => nome.replace(/\.(\w+)$/, '-p.$1');
