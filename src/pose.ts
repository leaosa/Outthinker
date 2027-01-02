/**
 * Onde cada coisa aparece quando um grupo está girado. No quadro salvo, o que está num grupo fica guardado como se ele
 * estivesse reto: é assim que as colunas são calculadas. Girar só muda a tela, em volta do centro do grupo.
 */
import { boxOver, foldedOver, footOf, groupAt, groupOf, isGroup, shownW, type Box, type Doc, type Group, type Node } from "./model";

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
/** Só o começo de uma caixa, do lado do nome: um grupo minimizado aparece com a largura do nome. */
export function trim(p: Pose, w: number): Pose {
  const a = (p.rot * Math.PI) / 180, cut = (p.w - w) / 2, c = mid(p);
  return cut > 0 ? { ...p, x: c.x - cut * Math.cos(a) - w / 2, y: c.y - cut * Math.sin(a) - p.h / 2, w } : p;
}
/** O espaço que um grupo pede com esta largura à vista. Como em footOf, girado cobre também ele reto. */
export function footShown(g: Group, w = shownW(g)): Box {
  if (w >= g.w || !g.rot) return footOf({ ...g, w: Math.min(w, g.w) }, g.h);
  const b = cover(trim(pose(g, []), w)), x = Math.min(b.x, g.x), y = Math.min(b.y, g.y);
  return { x, y, w: Math.max(b.x + b.w, g.x + w) - x, h: Math.max(b.y + b.h, g.y + g.h) - y };
}
/** Um ponto da tela, nas contas de dentro do grupo. */
export function within(doc: Doc, g: Group | null, p: Point): Point {
  if (!g) return p;
  return [g, ...around(doc, g)].reverse().reduce((q, o) => (o.rot ? spin(q, mid(o), -o.rot) : q), p);
}
/** O grupo que aparece neste ponto. */
export function groupUnder(doc: Doc, p: Point): Group | null {
  if (!isTurned(doc)) return groupAt(doc, p);
  const has = (g: Group) => { const q = within(doc, g, p); return q.x >= g.x && q.x <= g.x + shownW(g) && q.y >= g.y && q.y <= g.y + g.h; };
  return doc.groups.filter((g) => !foldedOver(doc, g) && has(g)).sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null;
}
/** A caixa reta que cobre o que aparece. */
export const cover = (p: Pose): Box => boxOver(p, p.rot);

/** Muda o ângulo de um grupo ou cartão. Minimizado, o grupo gira em volta do nome e leva junto o que está nele. */
export function turn(n: Node, deg: number, inner: Node[] = []) {
  const rot = ((Math.round(deg) % 360) + 360) % 360;
  const seen = () => (isGroup(n) && n.folded !== undefined ? mid(trim(pose(n, []), shownW(n))) : null), was = seen();
  if (rot) n.rot = rot;
  else delete n.rot;
  const now = seen();
  if (was && now) for (const o of [n, ...inner]) { o.x += was.x - now.x; o.y += was.y - now.y; }
}
/** O grupo mudou de tamanho: o canto onde fica o nome não sai do lugar. Devolve quanto ele e o que tem dentro andam. */
export function keepCorner(g: Group, before: number, wide = g.w): Point {
  if (!g.rot || !isGroup(g)) return { x: 0, y: 0 };
  const a = (g.rot * Math.PI) / 180, half = (g.h - before) / 2, side = (g.w - wide) / 2;
  return { x: -Math.sin(a) * half + (Math.cos(a) - 1) * side, y: (Math.cos(a) - 1) * half + Math.sin(a) * side };
}
