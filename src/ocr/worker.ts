/** Roda o leitor fora da tela, para o app não travar. A rede é fechada antes de qualquer print chegar aqui. */
import plain from "tesseract.js-core/tesseract-core-lstm.js";
import simd from "tesseract.js-core/tesseract-core-simd-lstm.js";
import { closeNetwork, openEngine, type Languages, type Picture } from "./engine";

closeNetwork(self);

type Message = { open: { wasm: Uint8Array; fast: boolean; languages: Languages } } | { id: number; image: Picture };
let engine: ReturnType<typeof openEngine> | null = null;

self.onmessage = async ({ data }: MessageEvent<Message>) => {
  if ("open" in data) {
    engine = openEngine(data.open.fast ? simd : plain, data.open.wasm, data.open.languages);
    engine.catch(() => {}); // o erro sai na primeira leitura
    return;
  }
  try {
    self.postMessage({ id: data.id, lines: (await engine!)(data.image) });
  } catch (e) {
    self.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
