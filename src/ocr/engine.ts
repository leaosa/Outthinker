/**
 * O leitor de texto (Tesseract em WebAssembly). Recebe tudo pronto na memória: o programa, os idiomas e a imagem.
 *
 * Este arquivo não sabe usar a rede, e a versão do Tesseract que o app leva foi montada sem ela: não abre imagem por
 * link e não tem a janela de depuração (GRAPHICS_DISABLED).
 */
import { flatten } from "./flatten";

interface Word { text: string; conf: number; x: number; y: number; r: number; b: number }
/** Uma linha lida, em pixels da imagem recebida. */
export interface Line { text: string; x: number; y: number; w: number; h: number; conf: number }

/** Uma imagem já aberta: pixels RGBA. */
export interface Picture { rgba: Uint8ClampedArray; w: number; h: number }

/** Português e inglês, lidos juntos. O Tesseract não separa pt-BR de pt-PT, nem inglês britânico de americano. */
export const LANGS = ["por", "eng"] as const;
export type Languages = Record<(typeof LANGS)[number], Uint8Array>;

interface Api {
  Init(path: null, langs: string, mode: number): number;
  SetVariable(name: string, value: string): boolean;
  SetImageFile(exif: number, angle: number): number;
  Recognize(monitor: null): number;
  GetTSVText(page: number): string;
}
interface Core { FS: { writeFile(path: string, data: Uint8Array): void; unlink(path: string): void }; TessBaseAPI: new () => Api }
export type CoreFactory = (options: object) => Promise<Core>;

/** Tudo que poderia sair para a rede dentro do trabalhador que lê os prints. */
const DOORS = ["fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource", "importScripts", "Worker", "SharedWorker", "BroadcastChannel"];
/** Fecha a rede para sempre neste contexto. Chamado antes de qualquer print chegar. */
export function closeNetwork(scope: object) {
  const shut = function () { throw new Error("O leitor de prints não usa a rede."); };
  for (const name of DOORS) Object.defineProperty(scope, name, { value: shut, writable: false, configurable: false });
  const nav = (scope as { navigator?: object }).navigator;
  if (nav) Object.defineProperty(nav, "sendBeacon", { value: shut, writable: false, configurable: false });
}

export async function openEngine(factory: CoreFactory, wasm: Uint8Array, languages: Languages): Promise<(image: Picture) => Line[]> {
  const core = await factory({ wasmBinary: wasm, print() {}, printErr() {} });
  for (const lang of LANGS) core.FS.writeFile(`./${lang}.traineddata`, languages[lang]);
  const api = new core.TessBaseAPI();
  if (api.Init(null, LANGS.join("+"), 1) !== 0) throw new Error("Não consegui abrir o leitor de texto.");
  api.SetVariable("tessedit_pageseg_mode", "3");
  return (image) => {
    core.FS.writeFile("/input", pgm(image));
    try {
      if (api.SetImageFile(1, 0) === 1) throw new Error("Não consegui abrir esta imagem.");
      if (api.Recognize(null) !== 0) throw new Error("Não consegui ler esta imagem.");
      return parseTsv(api.GetTSVText(0));
    } finally {
      core.FS.unlink("/input");
    }
  };
}

/** A imagem limpa no formato mais simples que o Tesseract abre: um cabeçalho e um byte por pixel. */
function pgm({ rgba, w, h }: Picture): Uint8Array {
  const head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`), out = new Uint8Array(head.length + w * h);
  out.set(head);
  out.set(flatten(rgba, w, h), head.length);
  return out;
}

const TIME = /^\d{1,2}:\d{2}\W?$/;

/** Junta as palavras da tabela do Tesseract em linhas. Um vão largo, ou a hora ao lado de uma mensagem, separa a linha. */
export function parseTsv(tsv: string): Line[] {
  const rows = new Map<string, Word[]>();
  for (const row of tsv.split("\n")) {
    const c = row.split("\t"), text = c.slice(11).join("\t").trim();
    if (c[0] !== "5" || !text) continue;
    const [x, y, w, h, conf] = c.slice(6, 11).map(Number), key = c.slice(1, 5).join("."), word = { text, conf, x, y, r: x + w, b: y + h };
    rows.set(key, [...(rows.get(key) ?? []), word]);
  }
  return [...rows.values()].flatMap((words) => {
    const tall = Math.max(...words.map((w) => w.b - w.y)), parts: Word[][] = [];
    words.forEach((w, i) => {
      const gap = i ? w.x - words[i - 1].r : Infinity;
      if (gap > tall * 2.2 || (TIME.test(w.text) && gap > tall * 0.5)) parts.push([]);
      parts[parts.length - 1].push(w);
    });
    return parts.map((p) => {
      const x = Math.min(...p.map((w) => w.x)), y = Math.min(...p.map((w) => w.y));
      return { text: p.map((w) => w.text).join(" "), x, y, w: Math.max(...p.map((w) => w.r)) - x, h: Math.max(...p.map((w) => w.b)) - y, conf: p.reduce((s, w) => s + w.conf, 0) / p.length };
    });
  });
}
