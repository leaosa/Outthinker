/** Faz a cópia menor de uma imagem, sem perdas na gravação. Roda num trabalhador separado (ver sharp.ts). */
interface Job { blob: Blob; width: number; worth: number }

/** Perfil de cor próprio, como nas fotos do iPhone: a cópia guarda as cores mais vivas que o comum da web não tem. */
async function wide(blob: Blob) {
  const head = new TextDecoder("latin1").decode(await blob.slice(0, 65536).arrayBuffer());
  return /ICC_PROFILE|iCCP|ICCP/.test(head);
}

/**
 * Reduz com o filtro de Lanczos, que mantém os detalhes finos nítidos. Trabalha com a cor já multiplicada pela
 * transparência, para não aparecer contorno escuro em volta de recortes.
 */
export function lanczos(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray<ArrayBuffer> {
  const weigh = (from: number, to: number) => Array.from({ length: to }, (_, i) => {
    const k = Math.max(1, from / to), mid = ((i + 0.5) * from) / to, a = Math.max(0, Math.ceil(mid - 3 * k - 0.5)), b = Math.min(from - 1, Math.floor(mid + 3 * k - 0.5));
    const w = new Float32Array(b - a + 1);
    let sum = 0;
    for (let j = a; j <= b; j++) {
      const x = Math.abs((j + 0.5 - mid) / k), p = Math.PI * x;
      sum += w[j - a] = x < 1e-6 ? 1 : x >= 3 ? 0 : (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
    }
    return { a, w: w.map((v) => v / sum) };
  });
  const across = weigh(sw, dw), down = weigh(sh, dh), mid = new Float32Array(dw * sh * 4), row = new Float32Array(sw * 4), out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0, o = 0; y < sh; y++) {
    for (let i = 0, s = y * sw * 4; i < row.length; i += 4, s += 4) {
      const al = src[s + 3] / 255;
      row[i] = src[s] * al; row[i + 1] = src[s + 1] * al; row[i + 2] = src[s + 2] * al; row[i + 3] = src[s + 3];
    }
    for (const { a, w } of across) {
      let r = 0, g = 0, b = 0, al = 0;
      for (let j = 0, i = a * 4; j < w.length; j++, i += 4) { const v = w[j]; r += row[i] * v; g += row[i + 1] * v; b += row[i + 2] * v; al += row[i + 3] * v; }
      mid[o++] = r; mid[o++] = g; mid[o++] = b; mid[o++] = al;
    }
  }
  const sum = new Float32Array(dw * 4);
  for (let y = 0, o = 0; y < dh; y++) {
    const { a, w } = down[y];
    sum.fill(0);
    for (let j = 0; j < w.length; j++) for (let i = 0, m = (a + j) * dw * 4, v = w[j]; i < sum.length; i++, m++) sum[i] += mid[m] * v;
    for (let i = 0; i < sum.length; i += 4, o += 4) {
      const al = Math.min(255, sum[i + 3]), k = al > 0 ? 255 / al : 0;
      out[o] = sum[i] * k; out[o + 1] = sum[i + 1] * k; out[o + 2] = sum[i + 2] * k; out[o + 3] = al;
    }
  }
  return out;
}

async function copy({ blob, width, worth }: Job): Promise<Blob | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    if (width > bitmap.width * worth) return null;
    const colorSpace: PredefinedColorSpace = (await wide(blob)) ? "display-p3" : "srgb", height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
    let from: CanvasImageSource = bitmap, w = bitmap.width, h = bitmap.height;
    const draw = (nw: number, nh: number) => {
      const c = new OffscreenCanvas(nw, nh), x = c.getContext("2d", { colorSpace, willReadFrequently: true })!;
      x.imageSmoothingQuality = "low"; // na metade exata, é a média de cada quatro pixels
      x.drawImage(from, 0, 0, nw, nh);
      [from, w, h] = [c, nw, nh];
    };
    // Um original enorme cai antes pela metade, até o dobro do que precisa: o filtro fino faz o resto bem mais rápido.
    do draw(w / 2 >= width * 2 ? Math.ceil(w / 2) : w, w / 2 >= width * 2 ? Math.ceil(h / 2) : h); while (w / 2 >= width * 2);
    const pixels = (from as unknown as OffscreenCanvas).getContext("2d")!.getImageData(0, 0, w, h), c = new OffscreenCanvas(width, height);
    c.getContext("2d", { colorSpace })!.putImageData(new ImageData(lanczos(pixels.data, w, h, width, height), width, height, { colorSpace }), 0, 0);
    // No Chromium (Windows e Android), WebP com qualidade 1 é sem perdas. Nos outros não há essa garantia: PNG.
    return await c.convertToBlob({ type: /Chrome\//.test(navigator.userAgent) ? "image/webp" : "image/png", quality: 1 });
  } finally { bitmap.close(); }
}

if ("WorkerGlobalScope" in globalThis) onmessage = async (e: MessageEvent<Job>) => {
  try { postMessage(await copy(e.data)); } catch (error) { postMessage(String(error)); }
};
