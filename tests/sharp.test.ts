import { expect, test } from "vitest";
import { widthFor, WIDTHS } from "../src/sharp";
import { lanczos } from "../src/shrink";

test("a cópia nunca tem menos pixels que a tela, nem é reduzida além de 70%", () => {
  for (let need = 182; need <= 1448; need += 7) {
    const w = widthFor(need, 4000);
    expect(w).toBeGreaterThanOrEqual(need);
    expect(need / w).toBeGreaterThan(0.7);
  }
  expect(widthFor(1500, 4000)).toBe(0); // muito perto: o original
  expect(widthFor(300, 400)).toBe(0); // já é pequena: o original
  expect(widthFor(0)).toBe(WIDTHS[0]);
});

test("reduzir mantém a cor e não suja a borda transparente", () => {
  const src = new Uint8ClampedArray(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) src.set(i % 64 < 32 ? [200, 100, 50, 255] : [0, 0, 0, 0], i * 4);
  const out = lanczos(src, 64, 64, 16, 16), px = (x: number) => [...out.slice((8 * 16 + x) * 4, (8 * 16 + x) * 4 + 4)];
  expect(px(2)).toEqual([200, 100, 50, 255]);
  expect(px(14)[3]).toBe(0);
  for (const x of [7, 8]) if (px(x)[3] > 8) for (const [i, v] of [200, 100, 50].entries()) expect(Math.abs(px(x)[i] - v)).toBeLessThan(8);
});
