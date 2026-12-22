import { describe, expect, it } from "vitest";
import { emptyDoc, groupOf, membersOf, newNote, newStroke, newVideo, type Doc, type Item } from "../src/model";
import { tidy, type Height } from "../src/tidy";

const height: Height = (o, w) => (o.type === "video" ? (w * 9) / 16 + 70 + o.why.length : o.type === "note" ? 50 + o.text.length : 80);
/** Quadro bagunçado, sempre o mesmo para a mesma semente. */
function mess(seed: number, videos = 40): Doc {
  let s = seed;
  const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  const d = emptyDoc();
  [614, 300, 900, 614, 580].forEach((w, i) => d.groups.push({ id: `g${i}`, name: "", color: "roxo", x: i * 1000, y: rnd(300), w, h: 500 }));
  for (let i = 0; i < videos; i++) d.items.push(newVideo(`video${String(i).padStart(6, "0")}`, { placed: i % 7 !== 6, x: rnd(5000), y: rnd(1800), w: 160 + rnd(400), why: "x".repeat(rnd(160)) }));
  for (let i = 0; i < 9; i++) d.items.push(newNote({ text: "x".repeat(rnd(200)), x: rnd(5000), y: rnd(1800), placed: true }));
  return d;
}
const box = (o: Item) => ({ id: o.id, x: o.x, y: o.y, w: o.w, h: height(o, o.w) });
const boxes = (d: Doc) => d.items.filter((o) => o.placed).map(box);
const apart = (list: { x: number; y: number; w: number; h: number }[]) =>
  list.every((a, i) => list.slice(i + 1).every((b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));

describe("organizar", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("bagunça %i: nada se sobrepõe, ninguém troca de grupo, e repetir não muda nada", (seed) => {
    const d = mess(seed);
    const members = () => d.groups.map((g) => [g.id, membersOf(d, g).map((o) => o.id).sort()]).sort();
    const before = members(), inbox = structuredClone(d.items.filter((o) => !o.placed));
    tidy(d, height);
    expect(members()).toEqual(before);
    expect(apart(boxes(d))).toBe(true);
    const grouped = before.flat(2);
    expect(apart([...d.groups, ...boxes(d).filter((b) => !grouped.includes(b.id))])).toBe(true);
    expect(d.items.filter((o) => !o.placed)).toEqual(inbox);
    const once = JSON.stringify(d);
    tidy(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });

  it("cartão solto num grupo entra nele, e o grupo cresce para caber", () => {
    const d = mess(3);
    tidy(d, height);
    const g = d.groups[0], v = d.items.find((o) => o.placed && groupOf(d, o) !== g)!, n = membersOf(d, g).length;
    Object.assign(v, { x: g.x + 40, y: g.y + 70 });
    tidy(d, height);
    expect(membersOf(d, g)).toHaveLength(n + 1);
    for (const m of membersOf(d, g)) expect(m.y + height(m, m.w)).toBeLessThanOrEqual(g.y + g.h);
  });

  it("o desenho em cima de um cartão vai com ele; quadro vazio não quebra", () => {
    const d = emptyDoc();
    tidy(d, height);
    const v = newVideo("aaaaaaaaaaa", { placed: true, x: 700, y: 900 });
    const s = newStroke([{ points: [[750, 940], [770, 960]], color: "#000", size: 2, brush: "caneta" }]);
    const dx = s.x - v.x, dy = s.y - v.y;
    d.items.push(v, s);
    tidy(d, height);
    expect(v).toMatchObject({ x: 0, y: 0 });
    expect(s).toMatchObject({ x: dx, y: dy });
  });

  it("desenhos soltos vão juntos para baixo, sem cobrir nada nem se separar", () => {
    const d = mess(5), line = (x: number, y: number) => newStroke([{ points: [[x, y], [x + 60, y + 30]], color: "#000", size: 2, brush: "caneta" }]);
    const a = line(-900, -900), b = line(-850, -880), dx = b.x - a.x, dy = b.y - a.y;
    d.items.push(a, b);
    tidy(d, height);
    expect([b.x - a.x, b.y - a.y]).toEqual([dx, dy]);
    for (const o of [...d.groups, ...boxes(d).filter((o) => o.id !== a.id && o.id !== b.id)]) expect(a.y).toBeGreaterThanOrEqual(o.y + o.h);
    const once = JSON.stringify(d);
    tidy(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });
});
