import { describe, expect, it } from "vitest";
import { emptyDoc, groupOf, membersOf, newNote, newStroke, newVideo, type Doc, type Item } from "../src/model";
import { tidy, tidyInside, type Height } from "../src/tidy";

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

describe("só dentro dos grupos", () => {
  const spread = (seed: number) => { const d = mess(seed); tidy(d, height); d.groups.forEach((g, i) => { for (const o of [g, ...membersOf(d, g)]) { o.x += i * 40; o.y += i * 900; } }); return d; };
  it.each([1, 2, 3, 4, 5, 6])("quadro %i: arruma por dentro, não troca ninguém de grupo, e repetir não muda nada", (seed) => {
    const d = spread(seed), g = d.groups[1];
    membersOf(d, g).forEach((o, i) => { o.x += (i % 3) * 9; o.y += (i % 2) * 13; });
    const who = () => d.groups.map((g) => membersOf(d, g).map((o) => o.id).sort()), before = who();
    tidyInside(d, height);
    expect(who()).toEqual(before);
    expect(apart(boxes(d).filter((b) => membersOf(d, g).some((o) => o.id === b.id)))).toBe(true);
    const once = JSON.stringify(d);
    tidyInside(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });

  const card = (id: string, x: number, y: number) => newVideo(id.padEnd(11, "x"), { id, placed: true, x, y });
  it("o que está solto e os outros grupos não saem do lugar", () => {
    const d = emptyDoc(), a = card("a", 40, 200), b = card("b", 60, 390), loose = card("solto", 903, 77), note = newNote({ text: "oi", placed: true, x: 1207, y: 31, rot: 8 });
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 700 }, { id: "h", name: "", color: "azul", x: 0, y: 833, w: 301, h: 200 });
    d.items.push(a, b, loose, note);
    const still = structuredClone([d.groups, loose, note]);
    tidyInside(d, height);
    expect([d.groups, loose, note]).toEqual(still);
    expect([a, b].map((o) => [o.x, o.y])).toEqual([[17, 47], [237, 47]]);
  });

  it("grupo estreitado refaz as colunas e continua com os mesmos cartões", () => {
    const d = emptyDoc(), items = ["a", "b", "c"].map((id, i) => card(id, 17 + (i % 2) * 220, 47 + (i >> 1) * 210)), below = { id: "h", name: "", color: "azul", x: 0, y: 500, w: 460, h: 200 };
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 220, h: 300 }, below);
    d.items.push(...items, card("z", 17, 547));
    tidyInside(d, height, new Map([["g", items], ["h", [d.items[3]]]]));
    expect(items.map((o) => o.x)).toEqual([17, 17, 17]);
    expect([membersOf(d, d.groups[0]).length, membersOf(d, below).length]).toEqual([3, 1]);
    expect(below.y).toBe(d.groups[0].h + 20);
  });

  it("grupo que cresce empurra só o que ele cobriria, sem puxar para dentro", () => {
    const d = emptyDoc(), under = card("embaixo", 20, 320), aside = card("lado", 600, 320);
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 300 });
    d.items.push(...[0, 1, 2, 3, 4].map((i) => card(`v${i}`, 20 + (i % 2) * 200, 50 + i * 30)), under, aside);
    tidyInside(d, height);
    const [g] = d.groups;
    expect(membersOf(d, g)).toHaveLength(5);
    expect(under.y).toBe(g.y + g.h + 20);
    expect([under.x, aside.x, aside.y]).toEqual([20, 600, 320]);
  });
});
