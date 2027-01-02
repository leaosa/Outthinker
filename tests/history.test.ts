import { expect, test } from "vitest";
import { History } from "../src/history";

test("volta exatamente a cada passo, guardando só as diferenças", () => {
  const h = new History(60), items = Array.from({ length: 300 }, (_, i) => ({ id: `i${i}`, x: i, text: "ação 🎬 ".repeat(20) })), all: string[] = [];
  for (let i = 0; i < 60; i++) {
    items[(i * 37) % 300].x += 1000;
    if (i % 7 === 0) items.push({ id: `n${i}`, x: 0, text: i % 2 ? "🎥" : "🎬" });
    if (i % 11 === 0) items.splice(i, 1);
    all.push(JSON.stringify(items));
    h.push(all.at(-1)!);
  }
  expect(h.size).toBe(60);
  expect(h.weight).toBeLessThan(all.join("").length / 4);
  while (all.length) expect(h.pop()).toBe(all.pop());
  expect(h.pop()).toBeUndefined();
  expect(h.size).toBe(0);
});

test("passa do limite: some o mais antigo", () => {
  const h = new History(3);
  for (const s of ["a", "ab", "", "abc", "abc"]) h.push(s);
  expect([h.pop(), h.pop(), h.pop(), h.pop()]).toEqual(["abc", "abc", "", undefined]);
});
