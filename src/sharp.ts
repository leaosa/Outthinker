/**
 * Imagens no tamanho em que aparecem. Uma foto de 12 megapixels ocupa 48 MB de memória mesmo num cartão pequeno; aqui
 * a tela usa uma cópia menor, sempre com pelo menos um pixel da imagem para cada pixel da tela. Ao aproximar, entra
 * uma cópia maior e, por fim, o original, que nunca é alterado e é o que vai para recortar, copiar, ler e exportar.
 *
 * As cópias são sem perdas, feitas uma vez e guardadas no aparelho, fora do arquivo do quadro.
 */
import { boards } from "./boards";
import { ready, whenNear } from "./lazy";
import { mediaUrl, nameOf, readMedia, mimeOf } from "./media";

/**
 * Cada largura é 1,4 vez a anterior. Assim o navegador nunca reduz a cópia abaixo de 70%, ponto em que ele passaria a
 * usar uma versão com metade do tamanho, e a imagem ficaria borrada.
 */
export const WIDTHS = [256, 362, 512, 724, 1024, 1448];
/** Uma cópia só compensa se for bem menor que o original. */
const WORTH = 0.75;
/** Zero é o original. */
export const widthFor = (need: number, real = Infinity) => WIDTHS.find((w) => w >= need && w <= real * WORTH) ?? 0;

// ---- as cópias ----

let board = "", have: Promise<Set<string>> = Promise.resolve(new Set());
/** Imagens já pequenas, ou que este sistema não soube copiar: usam o original. */
const whole = new Set<string>();
const making = new Map<string, Promise<string>>();

function known(id: string) {
  if (board !== id) { board = id; have = boards.minis(id).then((l) => new Set(l), () => new Set()); }
  return have;
}

/** Quanto a tela precisa desta cópia agora: 2 está à vista, 1 está perto, 0 não precisa mais. */
type Urgency = () => number;

async function urlOf(id: string, src: string, width: number, urgency: Urgency): Promise<string> {
  const name = nameOf(src), key = `${name}/${width}`;
  // Um SVG mantém a própria proporção dentro da caixa; assim ele também estica quando a pessoa quer.
  if (/\.svg$/.test(name)) return `${await mediaUrl(id, src)}#svgView(preserveAspectRatio(none))`;
  if (!width || whole.has(key)) return mediaUrl(id, src);
  const list = await known(id);
  if (list.has(key)) return boards.miniUrl(id, name, width);
  const job = `${id}/${key}`;
  let made = making.get(job);
  if (!made) {
    made = shrink(async () => new Blob([(await readMedia(id, src)) as BlobPart], { type: mimeOf(name) }), width, urgency)
      .then(async (small) => {
        if (small === "skip") return "";
        if (!small) { whole.add(key); return mediaUrl(id, src); }
        await boards.saveMini(id, name, width, new Uint8Array(await small.arrayBuffer()));
        list.add(key);
        return boards.miniUrl(id, name, width);
      })
      .catch(() => { whole.add(key); return mediaUrl(id, src); })
      .finally(() => making.delete(job));
    making.set(job, made);
  }
  return made;
}

/**
 * Trabalhadores separados fazem as cópias, para a tela não travar: primeiro o que está à vista. Parados, eles somem e
 * devolvem a memória.
 */
interface Job { read: () => Promise<Blob>; width: number; urgency: Urgency; ok(b: Blob | null | "skip"): void; no(e: unknown): void }
const queue: Job[] = [], idle: Worker[] = [], HANDS = (navigator.hardwareConcurrency ?? 2) >= 4 ? 2 : 1;
let hands = 0, resting = 0;
const shrink = (read: Job["read"], width: number, urgency: Urgency) => new Promise<Blob | null | "skip">((ok, no) => { queue.push({ read, width, urgency, ok, no }); pump(); });

function pump() {
  clearTimeout(resting);
  while (queue.length && hands < HANDS) {
    const job = queue.splice(queue.reduce((best, j, i) => (j.urgency() > queue[best].urgency() ? i : best), 0), 1)[0];
    if (!job.urgency()) { job.ok("skip"); continue; }
    hands++;
    void work(job).then(job.ok, job.no).finally(() => { hands--; pump(); });
  }
  if (!queue.length && !hands) resting = window.setTimeout(() => idle.splice(0).forEach((w) => w.terminate()), 5000);
}

async function work({ read, width }: Job): Promise<Blob | null> {
  const blob = await read(), w = idle.pop() ?? new Worker(new URL("./shrink.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise((ok, no) => {
      w.onmessage = (e: MessageEvent<Blob | null | string>) => (typeof e.data === "string" ? no(new Error(e.data)) : ok(e.data));
      w.onerror = () => no(new Error("sem cópia"));
      w.postMessage({ blob, width, worth: WORTH });
    });
  } finally { idle.push(w); }
}

// ---- na tela ----

interface Shown { img: HTMLImageElement; id: string; src: string; ratio: number; real?: number; width: number; asked: number; leaving: number }
const near = new Set<Shown>();
let zoom = 1, timer = 0;
/** Fora de vista por este tempo, a imagem sai da memória. */
const LEAVE = 8000;

/** O zoom ou o tamanho de um cartão mudou: quando parar, cada imagem visível troca para a cópia certa. */
export function resharpen(scale: number) {
  zoom = scale;
  clearTimeout(timer);
  timer = window.setTimeout(() => near.forEach((s) => void sharpen(s)), 160);
}

function wanted(s: Shown) {
  const { img } = s, k = (img.closest(".world") ? zoom : 1) * devicePixelRatio;
  // Cobrindo uma caixa de outra proporção, a imagem é desenhada mais larga que a caixa.
  return widthFor(Math.max(img.clientWidth, img.clientHeight * s.ratio) * k, s.real);
}

async function sharpen(s: Shown) {
  const { img } = s;
  if (!img.isConnected) { near.delete(s); return; }
  const width = wanted(s);
  if (s.asked === width) return;
  s.asked = width;
  const stale = () => s.asked !== width || !near.has(s);
  const get = () => urlOf(s.id, s.src, width, () => (stale() ? 0 : inSight(img) ? 2 : 1));
  let url = await get();
  // A mesma imagem em outro lugar da tela tinha pedido esta cópia e desistiu.
  if (!url && !stale()) url = await get();
  if (!stale()) await show(s, url, width, stale);
}

function inSight(img: HTMLElement) {
  const r = img.getBoundingClientRect();
  return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
}

async function show(s: Shown, url: string, width: number, stale: () => boolean) {
  const { img } = s;
  if (!url) { img.hidden = true; return; }
  if (img.getAttribute("src") === url) { s.width = width; return; }
  if (img.getAttribute("src")) {
    // Já há uma na tela: a nova só entra depois de aberta, sem piscar.
    const next = new Image();
    next.src = url;
    await next.decode().catch(() => {});
    if (stale()) return;
    img.decoding = "sync";
  } else {
    img.decoding = "async";
    img.classList.toggle("loading", !ready.has(url));
  }
  s.width = width;
  img.src = url;
}

/** `ratio` e `real` são a proporção e a largura do original, quando o quadro já sabe. */
export function sharpImage(id: string, src: string, alt = "", ratio = 1, real?: number): HTMLImageElement {
  const img = document.createElement("img");
  img.alt = alt;
  img.draggable = false;
  const s: Shown = { img, id, src, ratio, real, width: -1, asked: -1, leaving: 0 };
  img.addEventListener("load", () => {
    ready.add(img.src);
    img.classList.remove("loading");
    if (!s.real) {
      // Imagem de página: só agora dá para saber a proporção.
      s.ratio = img.naturalWidth / (img.naturalHeight || 1);
      if (!s.width) s.real = img.naturalWidth;
      void sharpen(s);
    }
  });
  img.addEventListener("error", () => {
    if (!img.getAttribute("src")) return;
    if (s.width <= 0) { img.hidden = true; return; }
    // A cópia não abriu: fica o original.
    whole.add(`${nameOf(src)}/${s.width}`);
    s.asked = -1;
    void sharpen(s);
  });
  whenNear(img, (is) => {
    clearTimeout(s.leaving);
    if (is) { near.add(s); void sharpen(s); return; }
    s.leaving = window.setTimeout(() => {
      near.delete(s);
      s.asked = s.width = -1;
      img.classList.add("loading");
      img.removeAttribute("src");
    }, LEAVE);
  });
  return img;
}
