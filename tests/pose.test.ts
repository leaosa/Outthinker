import { describe, expect, it } from "vitest";
import { emptyDoc, footOf, groupOf, heightOf, isGroup, newNote, placeInGroup, toggleFold, type Doc, type Group } from "../src/model";
import { around, groupUnder, pose, spin, turn, within } from "../src/pose";
import { tidy, tidyInside } from "../src/tidy";

function board(seed: number): Doc {
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n, d = emptyDoc();
  for (let i = 0; i < 6; i++) {
    const g: Group = { id: `g${i}`, name: "", color: "roxo", x: i * 1500, y: 0, w: [220, 460, 700][rnd(3)], h: 200 };
    d.groups.push(g);
    if (i > 3) placeInGroup(d, g, d.groups[rnd(i)]);
    if (rnd(3)) turn(g, rnd(360));
  }
  for (let i = 0; i < 20; i++) { const o = newNote({ id: `n${i}`, text: "palavra ".repeat(1 + rnd(40)), placed: true, x: -900, y: i * 900 }); if (!rnd(3)) turn(o, rnd(360)); d.items.push(o); if (i < 16) placeInGroup(d, o, d.groups[rnd(6)]); }
  return d;
}
const homes = (d: Doc) => Object.fromEntries([...d.groups, ...d.items].map((n) => [n.id, groupOf(d, n)?.id ?? ""]));
const places = (d: Doc) => [...d.groups, ...d.items].map((n) => [n.id, n.x, n.y, n.rot ?? 0]);

describe.each([["no automático", tidy], ["só por dentro", tidyInside]] as const)("girados, %s", (_, run) => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])("quadro %i: ninguém troca de grupo nem perde o giro, e repetir não muda nada", (seed) => {
    const d = board(seed), rot = d.groups.map((g) => g.rot);
    run(d, heightOf);
    const before = homes(d);
    for (let i = 0; i < 16; i++) expect(before[`n${i}`]).not.toBe("");
    for (let i = 16; i < 20; i++) expect(before[`n${i}`]).toBe("");
    const once = places(d);
    run(d, heightOf);
    expect(homes(d)).toEqual(before);
    // Sem arredondar: uma sobra de conta em ,5 viraria um ponto inteiro.
    places(d).forEach((p, i) => p.forEach((v, k) => (typeof v === "number" ? expect(v).toBeCloseTo(once[i][k] as number, 3) : expect(v).toBe(once[i][k]))));
    expect(d.groups.map((g) => g.rot)).toEqual(rot);
    const feet = d.groups.filter((g) => !groupOf(d, g)).map((g) => footOf(g, g.h));
    feet.forEach((a, i) => feet.slice(i + 1).forEach((b) => expect(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1).toBe(true)));
  });
});

it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])("quadro %i organizado: abrir e minimizar um grupo girado não o tira do lugar", (seed) => {
  const d = board(seed), corner = (g: Group) => spin(g, { x: g.x + g.w / 2, y: g.y + g.h / 2 }, g.rot ?? 0);
  tidy(d, heightOf);
  tidy(d, heightOf);
  for (const g of d.groups.filter((g) => !groupOf(d, g))) for (let i = 0; i < 2; i++) {
    const at = corner(g);
    toggleFold(d, g);
    tidy(d, heightOf, 2.4, true);
    expect(corner(g).x).toBeCloseTo(at.x, 3);
    expect(corner(g).y).toBeCloseTo(at.y, 3);
  }
});

it("um ponto da tela encontra o cartão certo dentro de grupos girados", () => {
  const d = board(4);
  tidyInside(d, heightOf);
  for (const o of d.items.filter((o) => groupOf(d, o))) {
    const p = pose({ x: o.x, y: o.y, w: o.w, h: heightOf(o), rot: o.rot }, around(d, o)), c = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
    expect(groupUnder(d, c)?.id).toBe(groupOf(d, o)!.id);
    const q = within(d, groupOf(d, o), c);
    expect(q.x).toBeCloseTo(o.x + o.w / 2, 3);
    expect(q.y).toBeCloseTo(o.y + heightOf(o) / 2, 3);
  }
});

it("minimizar e abrir um grupo girado não tira o canto do nome do lugar", () => {
  const d = emptyDoc(), g: Group = { id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 300, rot: 30 };
  d.groups.push(g);
  for (let i = 0; i < 6; i++) { const o = newNote({ text: "oi\n".repeat(4), placed: true }); d.items.push(o); placeInGroup(d, o, g); }
  tidyInside(d, heightOf);
  const corner = () => spin(g, { x: g.x + g.w / 2, y: g.y + g.h / 2 }, 30), at = corner();
  for (let i = 0; i < 4; i++) {
    toggleFold(d, g);
    tidyInside(d, heightOf);
    expect(corner().x).toBeCloseTo(at.x, 3);
    expect(corner().y).toBeCloseTo(at.y, 3);
  }
  expect(d.items.every((o) => !isGroup(o) && groupOf(d, o) === g)).toBe(true);
});
