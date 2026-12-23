/**
 * "Organizar": encaixa tudo em colunas, como os pins do Pinterest. Só contas, sem tela.
 *
 * Os grupos vêm primeiro e o que está solto preenche as colunas abaixo. A ordem é a de leitura (de cima para
 * baixo, da esquerda para a direita), então soltar um cartão em outro lugar muda a posição dele na fila, e
 * organizar de novo sem mudar nada não mexe em nada.
 */
import { byGroup, CARD_W, GROUP_HEAD, type Box, type Doc, type Group, type Item, type Pin, type Stroke } from "./model";

const GAP = 20;
/** Entre um grupo e o de baixo sobra espaço para o nome dele, que cresce quando o quadro está afastado. */
const BELOW = 68;
/** Uma coluna do quadro. Um grupo ocupa uma ou mais. */
const UNIT = CARD_W + GAP;
const PAD = 17, INNER = 14;

export type Height = (o: Item, w: number) => number;
interface At { x: number; y: number }

export const byReading = <T extends At>(list: T[]) => [...list].sort((a, b) => a.y - b.y || a.x - b.x);
const isPin = (o: Item): o is Pin => o.type !== "stroke";

const units = (g: Group) => Math.max(1, Math.round((g.w + GAP) / UNIT));
/** Põe os itens em colunas, em posições relativas ao grupo. Devolve a altura que eles pedem. */
function fill(g: Group, items: Pin[], tall: (o: Pin, w: number) => number): number {
  const cols = units(g), w = Math.floor((g.w - PAD * 2 - INNER * (cols - 1)) / cols);
  const bottoms = Array(cols).fill(GROUP_HEAD) as number[];
  for (const o of items) {
    const c = bottoms.indexOf(Math.min(...bottoms));
    delete o.rot;
    Object.assign(o, { x: PAD + c * (w + INNER), y: bottoms[c], w });
    bottoms[c] += tall(o, w) + INNER;
  }
  return Math.max(...bottoms) - INNER + PAD;
}

const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Com o "Organizar" desligado: arruma só o que está dentro de cada grupo. Grupos e cartões soltos ficam onde a
 * pessoa pôs, e o grupo só cresce para baixo. O que ficaria coberto por ele desce o necessário.
 */
export function tidyInside(doc: Doc, height: Height, members = byGroup(doc)) {
  const tall = (o: Pin, w: number) => Math.round(height(o, w));
  const grouped = new Set([...members.values()].flat());
  const strokes = anchors(doc, doc.items.filter(isPin).filter((o) => o.placed), doc.groups, height);
  const held = new Set<Item>(strokes.map((s) => s.stroke));
  const box = (o: Group | Item): Box => ({ x: o.x, y: o.y, w: o.w, h: "h" in o ? o.h : height(o, o.w) });
  const around: (Group | Item)[] = [...doc.groups, ...doc.items.filter((o) => o.placed && !grouped.has(o) && !held.has(o))];
  const push = (from: Group | Item, old: Box) => {
    const now = box(from);
    for (const o of around) {
      const was = box(o);
      if (o === from || !hits(now, was) || hits(old, was)) continue;
      const dy = Math.ceil(now.y + now.h + GAP - o.y);
      o.y += dy;
      for (const m of members.get(o.id) ?? []) if (!held.has(m)) m.y += dy;
      push(o, was);
    }
  };
  for (const g of byReading(doc.groups)) {
    const items = byReading(members.get(g.id)!.filter(isPin)), old = box(g);
    // Um grupo em cima de outro: mexer ali faria cartões trocarem de grupo.
    if (!items.length || doc.groups.some((o) => o !== g && hits(old, box(o)))) continue;
    const h = fill(g, items, tall);
    for (const o of items) { o.x += g.x; o.y += g.y; }
    if (h > g.h) { g.h = h; push(g, old); }
  }
  follow(strokes);
}

/** `shape` é a proporção da tela (largura por altura): o quadro inteiro deve caber bem nela. */
export function tidy(doc: Doc, height: Height, shape = 2.4) {
  const groups = byReading(doc.groups);
  const members = byGroup(doc);
  const inside = new Map(groups.map((g) => [g, byReading(members.get(g.id)!.filter(isPin))]));
  const grouped = new Set([...inside.values()].flat());
  const loose = byReading(doc.items.filter(isPin).filter((o) => o.placed && !grouped.has(o)));
  const strokes = anchors(doc, [...grouped, ...loose], groups, height);
  const tall = (o: Pin, w: number) => Math.round(height(o, w));

  // 1. Largura em colunas inteiras e altura no tamanho do conteúdo.
  for (const [g, items] of inside) {
    g.w = units(g) * UNIT - GAP;
    g.h = Math.max(140, fill(g, items, tall));
  }

  // 2. Quantas colunas: o quadro na proporção da tela.
  for (const o of loose) delete o.rot;
  const heights = new Map(loose.map((o) => [o, tall(o, CARD_W)]));
  const area = groups.reduce((s, g) => s + (g.w + GAP) * (g.h + BELOW), 0) + [...heights.values()].reduce((s, h) => s + UNIT * (h + GAP), 0);
  const widest = Math.max(1, ...groups.map(units));
  const cols = Math.max(shape > 1 ? 4 : 2, widest, Math.round(Math.sqrt(area * shape) / UNIT));
  const bottoms = Array(cols).fill(0) as number[];

  // 3. Grupos, sempre na mesma ordem de leitura em que estavam.
  let last = { x: -1, y: 0 };
  for (const g of groups) {
    const u = units(g);
    let best = { c: 0, y: Infinity };
    for (let c = 0; c + u <= cols; c++) {
      const low = Math.max(last.y, ...bottoms.slice(c, c + u));
      const y = low === last.y && c * UNIT < last.x ? low + 1 : low;
      if (y < best.y) best = { c, y };
    }
    last = { x: best.c * UNIT, y: best.y };
    Object.assign(g, last);
    bottoms.fill(g.y + g.h + BELOW, best.c, best.c + u);
    for (const o of inside.get(g)!) { o.x += g.x; o.y += g.y; }
  }

  // 4. O que está solto vai sempre para a coluna mais curta.
  for (const o of loose) {
    const c = bottoms.indexOf(Math.min(...bottoms));
    Object.assign(o, { x: c * UNIT, y: bottoms[c], w: CARD_W });
    bottoms[c] += heights.get(o)! + GAP;
  }
  follow(strokes);

  // 5. Desenhos soltos ficam abaixo de tudo, juntos: um esquema de vários traços não se desfaz.
  const held = new Set(strokes.map((s) => s.stroke));
  const free = doc.items.filter((o): o is Stroke => o.type === "stroke" && o.placed && !held.has(o));
  if (free.length) {
    const x = Math.min(...free.map((o) => o.x)), y = Math.min(...free.map((o) => o.y)), low = Math.max(...bottoms);
    for (const o of free) { o.x -= x; o.y += low - y; }
  }
}

const follow = (strokes: ReturnType<typeof anchors>) => { for (const { stroke, on, dx, dy } of strokes) Object.assign(stroke, { x: on.x + dx, y: on.y + dy }); };
/** Um desenho feito em cima de um cartão, nota ou grupo acompanha ele. */
function anchors(doc: Doc, pins: Pin[], groups: Group[], height: Height) {
  const strokes = doc.items.filter((o): o is Stroke => o.type === "stroke" && o.placed);
  if (!strokes.length) return [];
  const boxes = [...pins.map((on) => ({ on: on as At, x: on.x, y: on.y, w: on.w, h: height(on, on.w) })), ...groups.map((on) => ({ on: on as At, x: on.x, y: on.y, w: on.w, h: on.h }))];
  return strokes.flatMap((stroke) => {
    const x = stroke.x + stroke.w / 2, y = stroke.y + (stroke.w * stroke.bh) / (stroke.bw || 1) / 2;
    const b = boxes.find((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
    return b ? [{ stroke, on: b.on, dx: stroke.x - b.x, dy: stroke.y - b.y }] : [];
  });
}
