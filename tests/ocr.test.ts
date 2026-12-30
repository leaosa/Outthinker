import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";
import { inflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toNote } from "../src/receive";
import { toBlocks } from "../src/ocr/blocks";
import { closeNetwork, openEngine, parseTsv, type CoreFactory, type Line, type Picture } from "../src/ocr/engine";

const file = (path: string) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
const core = createRequire(import.meta.url)("tesseract.js-core/tesseract-core-simd-lstm.js") as CoreFactory;
const open = () => openEngine(core, file("node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm"), { por: file("public/ocr/por.traineddata"), eng: file("public/ocr/eng.traineddata") });
/** Abre um PNG RGB de 8 bits sem depender de navegador. */
function png(path: string): Picture {
  const f = Buffer.from(file(path)), w = f.readUInt32BE(16), h = f.readUInt32BE(20), parts: Buffer[] = [];
  for (let i = 8; i < f.length; i += 12 + f.readUInt32BE(i)) if (f.toString("latin1", i + 4, i + 8) === "IDAT") parts.push(f.subarray(i + 8, i + 8 + f.readUInt32BE(i)));
  const raw = inflateSync(Buffer.concat(parts)), rgba = new Uint8ClampedArray(w * h * 4), row = w * 3, px = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) {
    const a = x > 2 ? px[y * row + x - 3] : 0, b = y ? px[(y - 1) * row + x] : 0, c = x > 2 && y ? px[(y - 1) * row + x - 3] : 0, p = a + b - c;
    const [pa, pb, pc] = [a, b, c].map((v) => Math.abs(p - v)), paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    px[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][raw[y * (row + 1)]];
  }
  for (let i = 0; i < w * h; i++) rgba.set([px[i * 3], px[i * 3 + 1], px[i * 3 + 2], 255], i * 4);
  return { rgba, w, h };
}
const line = (text: string, x: number, y: number, w = 300, h = 20, conf = 90): Line => ({ text, x, y, w, h, conf });

afterEach(() => vi.restoreAllMocks());

describe("leitura de prints", () => {
  it("lê português e inglês britânico sem tocar na rede", async () => {
    const never = () => { throw new Error("tentou usar a rede"); };
    const doors = [
      vi.spyOn(globalThis, "fetch").mockImplementation(never), vi.spyOn(net.Socket.prototype, "connect").mockImplementation(never),
      vi.spyOn(dns, "lookup").mockImplementation(never as never), vi.spyOn(dgram, "createSocket").mockImplementation(never),
    ];
    const read = await open(), blocks = toBlocks(read(png("tests/fixtures/print-notas.png")), 780, 880);
    expect(blocks.filter((b) => b.on).map((b) => b.text)).toEqual([
      "Bolo de fubá da Lúcia\n3 ovos, 2 xícaras de fubá, açúcar.\nAssar por 40 minutos em forno médio.",
      "Colour study\nOrganise the palette by mood:\ngrey sky, favourite blues.",
    ]);
    expect(blocks.filter((b) => !b.on).map((b) => b.text)).toEqual(["16:42", "87%", "Minhas notas"]);
    for (const d of doors) expect(d).not.toHaveBeenCalled();
  }, 30_000);

  it("lê balões em modo escuro e deixa a hora de fora", async () => {
    const read = await open(), blocks = toBlocks(read(png("tests/fixtures/print-escuro.png")), 1080, 900);
    expect(blocks.filter((b) => b.on).map((b) => b.text)).toEqual([
      "Ideia para o mural: pintar a estação de trem vista de cima, com a chuva e os guarda-chuvas coloridos",
      "Comprar: papel 300 g, nanquim, pincel n° 6 e fita crepe", // º e ° são quase iguais na tela
    ]);
  }, 30_000);

  it("fecha a rede do trabalhador", () => {
    const scope = { fetch: () => 1, navigator: { sendBeacon: () => true } } as unknown as typeof globalThis;
    closeNetwork(scope);
    expect(() => scope.fetch("https://example.com")).toThrow("não usa a rede");
    expect(() => new scope.XMLHttpRequest()).toThrow("não usa a rede");
    expect(() => scope.navigator.sendBeacon("https://example.com")).toThrow("não usa a rede");
    expect(() => { "use strict"; (scope as { fetch: unknown }).fetch = () => 1; }).toThrow();
  });

  it("não leva nenhum endereço de fora no código do leitor", () => {
    for (const path of ["src/ocr/engine.ts", "src/ocr/worker.ts", "src/ocr/read.ts", "src/ocr/flatten.ts", "src/ocr/blocks.ts", "node_modules/tesseract.js-core/tesseract-core-lstm.js", "node_modules/tesseract.js-core/tesseract-core-simd-lstm.js"])
      expect(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), path).not.toMatch(/https?:\/\/|wss?:\/\//);
  });
});

describe("notas de um print", () => {
  it("separa colunas e o que está longe", () => {
    const blocks = toBlocks([line("Compras", 20, 100, 90), line("café, arroz e pão", 20, 130), line("Ideias", 400, 100, 70), line("pintar a rua de noite", 400, 130), line("Outra nota bem mais embaixo aqui", 20, 300)], 800, 900);
    expect(blocks.map((b) => b.text)).toEqual(["Compras\ncafé, arroz e pão", "Ideias\npintar a rua de noite", "Outra nota bem mais embaixo aqui"]);
    expect(blocks.every((b) => b.on)).toBe(true);
  });
  it("junta a frase que quebrou por falta de espaço, mas não uma lista", () => {
    expect(toBlocks([line("treinar perspectiva com o", 20, 100, 300), line("desenho da estação", 20, 130, 200)], 400, 900)[0].text).toBe("treinar perspectiva com o desenho da estação");
    expect(toBlocks([line("café", 20, 100, 50), line("arroz", 20, 130, 60), line("tomate e manjericão", 20, 160, 250)], 400, 900)[0].text).toBe("café\narroz\ntomate e manjericão");
  });
  it("joga fora ícones lidos como letra", () => {
    expect(toBlocks([line("[<< |", 0, 100), line("xyz abc", 0, 200, 300, 20, 12), line("©", 0, 300)], 400, 900)).toEqual([]);
  });
  it("lê a tabela do Tesseract", () => {
    const row = (word: number, x: number, text: string) => `5\t1\t1\t1\t1\t${word}\t${x}\t10\t40\t20\t90\t${text}`;
    expect(parseTsv(["1\t1\t0\t0\t0\t0\t0\t0\t800\t600\t-1\t", row(1, 10, "Boa"), row(2, 60, "noite"), ""].join("\n"))).toEqual([{ text: "Boa noite", x: 10, y: 10, w: 90, h: 20, conf: 90 }]);
  });
});

describe("guardar", () => {
  it("a primeira linha curta vira título", () => {
    expect(toNote("Bolo de fubá\n3 ovos")).toMatchObject({ type: "text", md: "**Bolo de fubá**\n\n3 ovos" });
    expect(toNote("uma frase só")).toMatchObject({ md: "uma frase só" });
    expect(toNote("- café\n- pão")).toMatchObject({ md: "- café\n- pão" });
  });
});
