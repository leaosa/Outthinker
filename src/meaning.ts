/**
 * Dicionário de sentidos: cada palavra comum do português e do inglês vira uma lista de números, e palavras de
 * sentido parecido têm números parecidos ("aquarela" fica perto de "watercolor"). Vem dentro do app e roda aqui
 * mesmo: nenhum texto sai do aparelho. O arquivo é gerado por scripts/sentidos.py.
 */
let words: string[] = [], dim = 0, zipf = new Uint8Array(), data = new Int8Array(), norms = new Float32Array();
let index = new Map<string, number>();
export let version = 0;

export function read(buffer: ArrayBuffer) {
  const [n, d, size] = new Uint32Array(buffer, 0, 3);
  words = new TextDecoder().decode(new Uint8Array(buffer, 12, size)).split("\n");
  if (words.length !== n || buffer.byteLength !== 12 + size + n + n * d) throw new Error("dicionário incompleto");
  dim = d;
  zipf = new Uint8Array(buffer, 12 + size, n);
  data = new Int8Array(buffer, 12 + size + n, n * d);
  norms = new Float32Array(n);
  index = new Map(words.map((w, i) => [w, i]));
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * d; j < (i + 1) * d; j++) s += data[j] * data[j]; norms[i] = Math.sqrt(s) || 1; }
  version++;
}
/** Sem o dicionário o app ainda organiza, só que pelas palavras exatas. */
export async function loadMeaning(url: string): Promise<void> {
  try { read(await (await fetch(url)).arrayBuffer()); } catch (e) { console.warn("Dicionário de sentidos:", e); }
}

/** Posição da palavra, ou da forma mais parecida dela. A palavra chega sem acento. */
export function find(word: string): number {
  for (const w of [word, word.replace(/s$/, ""), word.replace(/(?:es|ns|is)$/, (e) => ({ es: "", ns: "m", is: "l" })[e]!), word.replace(/a$/, "o"), word.replace(/(?:inho|inha)$/, "o"), word.replace(/mente$/, "")]) {
    const i = w.length > 2 ? index.get(w) : undefined;
    if (i !== undefined) return i;
  }
  return -1;
}
/** As palavras mais usadas que começam assim. */
export function startingWith(prefix: string, max: number): number[] {
  let lo = 0, hi = words.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (words[mid] < prefix) lo = mid + 1; else hi = mid; }
  const found: number[] = [];
  for (; lo < words.length && words[lo].startsWith(prefix); lo++) found.push(lo);
  return found.sort((a, b) => zipf[b] - zipf[a]).slice(0, max);
}
export function closeness(a: number, b: number): number {
  let s = 0;
  for (let i = a * dim, j = b * dim, end = i + dim; i < end; i++, j++) s += data[i] * data[j];
  return s / (norms[a] * norms[b]);
}
/** Quanto a palavra diz sobre o assunto, de 0,15 (muito comum) a 1 (rara). */
export const rarity = (i: number) => Math.min(1, Math.max(0.15, (7.2 - zipf[i] / 25) / 3));

/** O sentido de um texto inteiro: a média das palavras, com mais peso para as raras. */
export function meaningOf(list: string[]): Float32Array | null {
  const out = new Float32Array(dim);
  let any = false;
  for (const w of list) {
    const i = find(w);
    if (i < 0) continue;
    any = true;
    const k = rarity(i) / norms[i];
    for (let j = 0; j < dim; j++) out[j] += data[i * dim + j] * k;
  }
  return any ? unit(out) : null;
}
export function unit(v: Float32Array): Float32Array {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
