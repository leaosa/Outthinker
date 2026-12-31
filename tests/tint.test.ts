import { expect, test } from "vitest";
import { changed, paint, pieces, shift } from "../src/tint";

const red = "#e03131", blue = "#1971c2";

test("pintar um trecho só mexe nele, e a última cor vence", () => {
  const one = paint([], 2, 8, red);
  expect(paint(one, 4, 6, blue)).toEqual([{ from: 2, to: 4, color: red }, { from: 4, to: 6, color: blue }, { from: 6, to: 8, color: red }]);
  expect(paint(one, 4, 6)).toEqual([{ from: 2, to: 4, color: red }, { from: 6, to: 8, color: red }]);
  expect(paint(one, 8, 10, red)).toEqual([{ from: 2, to: 10, color: red }]);
  expect(paint(one, 0, 20)).toEqual([]);
});

test("a cor acompanha o texto enquanto se escreve", () => {
  const t = [{ from: 4, to: 8, color: red }];
  const typed = (a: string, b: string) => { const c = changed(a, b); return shift(t, c.from, c.to, c.length).map((x) => b.slice(x.from, x.to)); };
  expect(typed("uma casa azul", "e uma casa azul")).toEqual(["casa"]);
  expect(typed("uma casa azul", "uma ca-sa azul")).toEqual(["ca-sa"]);
  expect(typed("uma casa azul", "uma casas azul")).toEqual(["casa"]);
  expect(typed("uma casa azul", "uma ca azul")).toEqual(["ca"]);
  expect(typed("uma casa azul", "uma azul")).toEqual([]);
  expect(typed("uma casa azul", "uma casa")).toEqual(["casa"]);
});

test("cortar um trecho nas trocas de cor", () => {
  expect(pieces([{ from: 2, to: 4, color: red }], 0, 6)).toEqual([{ from: 0, to: 2 }, { from: 2, to: 4, color: red }, { from: 4, to: 6 }]);
  expect(pieces([{ from: 2, to: 4, color: red }], 3, 4)).toEqual([{ from: 3, to: 4, color: red }]);
});
