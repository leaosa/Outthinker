/**
 * Onde cada coisa aparece quando um grupo está girado. No quadro salvo, o que está num grupo fica guardado como se ele
 * estivesse reto: é assim que as colunas são calculadas. Girar só muda a tela, em volta do centro do grupo.
 */
import { boxOver, foldedOver, groupAt, groupOf, isGroup, type Box, type Doc, type Group, type Node } from "./model";

interface Point { x: number; y: number }
export interface Pose extends Box { rot: number }

const mid = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export function spin(p: Point, c: Point, deg: number): Point {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), x = p.x - c.x, y = p.y - c.y;
  return { x: c.x + x * cos - y * sin, y: c.y + x * sin + y * cos };
}
export const isTurned = (doc: Doc) => doc.groups.some((g) => g.rot);

/** Os grupos em volta, do mais de dentro para o mais de fora. */
export function around(doc: Doc, n: Node): Group[] {
  const out: Group[] = [];
  for (let g = groupOf(doc, n); g && out.length < 50; g = groupOf(doc, g)) out.push(g);
  return out;
}
/** A caixa como aparece: `chain` são os grupos em volta. */
export function pose(b: Box & { rot?: number }, chain: Group[]): Pose {
  let c = mid(b), rot = b.rot ?? 0;
  for (const g of chain) if (g.rot) { c = spin(c, mid(g), g.rot); rot += g.rot; }
  return { x: c.x - b.w / 2, y: c.y - b.h / 2, w: b.w, h: b.h, rot: rot % 360 };
}
/** Um ponto da tela, nas contas de dentro do grupo. */
export function within(doc: Doc, g: Group | null, p: Point): Point {
  if (!g) return p;
  return [g, ...around(doc, g)].reverse().reduce((q, o) => (o.rot ? spin(q, mid(o), -o.rot) : q), p);
}
/** O grupo que aparece neste ponto. */
export function groupUnder(doc: Doc, p: Point): Group | null {
  if (!isTurned(doc)) return groupAt(doc, p);
  const has = (g: Group) => { const q = within(doc, g, p); return q.x >= g.x && q.x <= g.x + g.w && q.y >= g.y && q.y <= g.y + g.h; };
  return doc.groups.filter((g) => !foldedOver(doc, g) && has(g)).sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null;
}
/** A caixa reta que cobre o que aparece. */
export const cover = (p: Pose): Box => boxOver(p, p.rot);

/** Muda o ângulo de um grupo ou cartão. */
export function turn(n: Node, deg: number) {
  const rot = ((Math.round(deg) % 360) + 360) % 360;
  if (rot) n.rot = rot;
  else delete n.rot;
}
/** O grupo mudou de altura: o canto onde fica o nome não sai do lugar. Devolve quanto ele e o que tem dentro andam. */
export function keepCorner(g: Group, before: number): Point {
  if (!g.rot || !isGroup(g)) return { x: 0, y: 0 };
  const a = (g.rot * Math.PI) / 180, half = (g.h - before) / 2;
  return { x: -Math.sin(a) * half, y: (Math.cos(a) - 1) * half };
}
