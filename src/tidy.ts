/**
 * "Organizar": encaixa tudo em colunas, como os pins do Pinterest. Só contas, sem tela.
 *
 * Os grupos vêm primeiro e o que está solto preenche as colunas abaixo. A ordem é a de leitura (de cima para
 * baixo, da esquerda para a direita), então soltar um cartão em outro lugar muda a posição dele na fila, e
 * organizar de novo sem mudar nada não mexe em nada.
 */
import { byGroup, CARD_W, GROUP_HEAD, type Doc, type Group, type Item, type Pin, type Stroke } from "./model";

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
  const units = (g: Group) => Math.max(1, Math.round((g.w + GAP) / UNIT));
  for (const [g, items] of inside) {
    const cols = units(g);
    g.w = cols * UNIT - GAP;
    const w = Math.floor((g.w - PAD * 2 - INNER * (cols - 1)) / cols);
    const bottoms = Array(cols).fill(GROUP_HEAD) as number[];
    for (const o of items) {
      const c = bottoms.indexOf(Math.min(...bottoms));
      delete o.rot;
      // Por enquanto relativo ao grupo, que ainda vai mudar de lugar.
      Object.assign(o, { x: PAD + c * (w + INNER), y: bottoms[c], w });
      bottoms[c] += tall(o, w) + INNER;
    }
    g.h = Math.max(140, Math.max(...bottoms) - INNER + PAD);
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
  for (const { stroke, on, dx, dy } of strokes) Object.assign(stroke, { x: on.x + dx, y: on.y + dy });

  // 5. Desenhos soltos ficam abaixo de tudo, juntos: um esquema de vários traços não se desfaz.
  const held = new Set(strokes.map((s) => s.stroke));
  const free = doc.items.filter((o): o is Stroke => o.type === "stroke" && o.placed && !held.has(o));
  if (free.length) {
    const x = Math.min(...free.map((o) => o.x)), y = Math.min(...free.map((o) => o.y)), low = Math.max(...bottoms);
    for (const o of free) { o.x -= x; o.y += low - y; }
  }
}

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
