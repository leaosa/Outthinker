/**
 * Lê o texto de um print, sempre neste aparelho.
 *
 * O programa e os idiomas são arquivos do próprio app (nada é baixado), e a leitura roda num trabalhador com a rede
 * fechada (ver worker.ts e engine.ts). A imagem nunca sai do app.
 */
import plainWasm from "tesseract.js-core/tesseract-core-lstm.wasm?url";
import simdWasm from "tesseract.js-core/tesseract-core-simd-lstm.wasm?url";
import { toBlocks, type Block } from "./blocks";
import { LANGS, type Languages, type Line, type Picture } from "./engine";

/** Sem uso por um minuto, o leitor devolve a memória. */
const REST = 60_000;
/** Lado maior que o leitor recebe: mais que isso só demora mais. */
const MAX = 3200;

/** A menor função que usa instruções SIMD, para saber se o aparelho aceita a versão rápida. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

let worker: Promise<Worker> | null = null, timer = 0, count = 0, busy = 0;
const waiting = new Map<number, { ok: (lines: Line[]) => void; no: (e: Error) => void }>();

const own = async (path: string) => {
  const url = new URL(path, location.href);
  if (url.origin !== location.origin) throw new Error("O leitor só usa arquivos do próprio app.");
  const r = await fetch(url);
  if (!r.ok) throw new Error("Falta uma parte do leitor de texto no app.");
  return new Uint8Array(await r.arrayBuffer());
};

function stop() {
  const old = worker;
  worker = null;
  void old?.then((w) => w.terminate(), () => {});
}
function fail(e: Error) {
  for (const { no } of waiting.values()) no(e);
  waiting.clear();
  stop();
}

async function start(): Promise<Worker> {
  const fast = WebAssembly.validate(SIMD);
  const [wasm, ...data] = await Promise.all([own(fast ? simdWasm : plainWasm), ...LANGS.map((l) => own(`/ocr/${l}.traineddata`))]);
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = ({ data: { id, lines, error } }: MessageEvent<{ id: number; lines: Line[]; error?: string }>) => {
    const job = waiting.get(id);
    waiting.delete(id);
    if (error) job?.no(new Error(error));
    else job?.ok(lines);
  };
  w.onerror = () => fail(new Error("O leitor de texto parou."));
  w.postMessage({ open: { wasm, fast, languages: Object.fromEntries(LANGS.map((l, i) => [l, data[i]])) as Languages } });
  return w;
}

/** Abre a imagem num tamanho bom de ler. */
async function prepare(image: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(image).catch(() => { throw new Error("Não consegui abrir esta imagem."); });
  const side = Math.max(bitmap.width, bitmap.height), small = Math.min(bitmap.width, bitmap.height);
  // Letra pequena demais é o que mais atrapalha: um print pequeno é ampliado.
  const k = Math.min(MAX / side, small < 700 ? 2 : 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = "high";
  c.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { rgba: c.getImageData(0, 0, canvas.width, canvas.height).data, w: canvas.width, h: canvas.height };
}

export async function readPrint(image: Blob): Promise<Block[]> {
  clearTimeout(timer);
  busy++;
  try {
    const picture = await prepare(image), { w, h } = picture;
    worker ??= start();
    const reader = await worker.catch((e) => { worker = null; throw e; });
    const id = ++count;
    const lines = await new Promise<Line[]>((ok, no) => { waiting.set(id, { ok, no }); reader.postMessage({ id, image: picture }, [picture.rgba.buffer as ArrayBuffer]); });
    return toBlocks(lines, w, h);
  } finally {
    if (!--busy) timer = window.setTimeout(stop, REST);
  }
}
