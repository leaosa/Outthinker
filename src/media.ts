/** Imagens dos quadros: guardar, medir e saber se têm movimento. No documento só entra `media/<conteúdo>.<tipo>`. */
import { boards, extOf, mimeOf } from "./boards";
import { compactSoon } from "./compact";

export interface MediaInfo { src: string; nw: number; nh: number; tint: string; animated: boolean }
export type Media = Map<string, Uint8Array>;

export const nameOf = (src: string) => src.replace(/^media\//, "");
export const isVideoFile = (src: string) => /\.(mp4|webm)$/.test(src);
export const mediaUrl = (board: string, src: string) => boards.mediaUrl(board, nameOf(src));
export async function readMedia(board: string, src: string): Promise<Uint8Array> {
  const r = await fetch(await mediaUrl(board, src));
  if (!r.ok) throw new Error("A imagem não foi encontrada.");
  return new Uint8Array(await r.arrayBuffer());
}

async function hash(bytes: Uint8Array) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(d.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Só olha os marcadores do arquivo, sem abrir a imagem toda. */
export function isAnimated(bytes: Uint8Array, mime: string): boolean {
  if (mime.startsWith("video/")) return true;
  const find = (text: string, end = bytes.length) => {
    const t = [...text].map((c) => c.charCodeAt(0));
    outer: for (let i = 0; i < end - t.length; i++) {
      for (let j = 0; j < t.length; j++) if (bytes[i + j] !== t[j]) continue outer;
      return i;
    }
    return -1;
  };
  if (mime === "image/webp") return find("ANIM", Math.min(bytes.length, 4096)) >= 0;
  if (mime === "image/png") return find("acTL", Math.min(bytes.length, 4096)) >= 0;
  if (mime !== "image/gif") return false;
  // Mais de um bloco de controle de quadro (21 F9 04) quer dizer mais de um quadro.
  let frames = 0;
  for (let i = 0; i < bytes.length - 7; i++) if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4 && bytes[i + 7] === 0 && ++frames > 1) return true;
  return false;
}

function tintOf(source: CanvasImageSource): string {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 1, 1);
  x.drawImage(source, 0, 0, 1, 1);
  const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Mede a imagem. Lança erro se o sistema não souber abrir. */
export async function inspect(bytes: Uint8Array, mime: string): Promise<Omit<MediaInfo, "src">> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  try {
    if (mime.startsWith("video/")) {
      const v = document.createElement("video");
      v.muted = true;
      v.preload = "auto";
      await new Promise<void>((resolve, reject) => {
        v.onloadeddata = () => resolve();
        v.onerror = () => reject(new Error("Não consegui abrir este vídeo."));
        v.src = url;
      });
      return { nw: v.videoWidth || 16, nh: v.videoHeight || 9, tint: tintOf(v), animated: true };
    }
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error("Não consegui abrir esta imagem."); });
    return { nw: img.naturalWidth || 800, nh: img.naturalHeight || 600, tint: tintOf(img), animated: isAnimated(bytes, mime) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Um BMP comum (24 bits, sem transparência nem perfil de cor) vira PNG com os mesmos pixels, muitas vezes menor. */
async function plainBmpToPng(bytes: Uint8Array): Promise<Uint8Array | null> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 54 || v.getUint32(14, true) !== 40 || v.getUint16(28, true) !== 24) return null;
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/bmp" })).catch(() => null);
  if (!bitmap) return null;
  const c = document.createElement("canvas");
  c.width = bitmap.width;
  c.height = bitmap.height;
  c.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
  return blob && new Uint8Array(await blob.arrayBuffer());
}

export async function saveMedia(board: string, bytes: Uint8Array, mime: string): Promise<MediaInfo> {
  const ext = extOf(mime);
  if (!ext) throw new Error("Este tipo de imagem não é aceito.");
  const png = mime === "image/bmp" && (await plainBmpToPng(bytes));
  if (png) return saveMedia(board, png, "image/png");
  const info = await inspect(bytes, mime);
  const name = `${await hash(bytes)}.${ext}`;
  await boards.saveMedia(board, name, bytes);
  compactSoon();
  return { src: `media/${name}`, ...info };
}

export function decodeDataUrl(url: string): { bytes: Uint8Array; mime: string } | null {
  const m = url.match(/^data:([^;,]*)(;[^,]*)?,(.*)$/s);
  if (!m) return null;
  try {
    const raw = m[2]?.includes("base64") ? atob(m[3]) : unescape(encodeURIComponent(decodeURIComponent(m[3])));
    return { bytes: Uint8Array.from(raw, (c) => c.charCodeAt(0)), mime: m[1] || "application/octet-stream" };
  } catch {
    return null;
  }
}

/** Todas as imagens citadas num documento. */
export const refsOf = (json: string) => [...new Set(json.match(/media\/[0-9A-Za-z]+\.[a-z0-9]+/g) ?? [])];
export { mimeOf };
