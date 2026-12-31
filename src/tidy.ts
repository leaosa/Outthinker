/**
 * "Organizar": encaixa tudo em colunas, como os pins do Pinterest. Só contas, sem tela.
 *
 * Os grupos vêm primeiro e o que está solto preenche as colunas abaixo, na ordem de leitura (de cima para baixo, da
 * esquerda para a direita). Dentro de um grupo, cada cartão fica na coluna em que a pessoa pôs: mover um não troca
 * os outros de coluna. Organizar de novo sem mudar nada não mexe em nada.
 */
import { CARD_W, closedW, foldedOver, footOf, GROUP_HEAD, groupOf, hold, isGroup, placeInGroup, shownW, strokeHeight, type Box, type Doc, type Group, type Item, type Node, type Pin, type Stroke } from "./model";
import { footShown, keepCorner } from "./pose";

const GAP = 20;
/** Entre um grupo e o de baixo sobra espaço para o nome dele, que cresce quando o quadro está afastado. */
const BELOW = 68;
/** Uma coluna do quadro. Um grupo ocupa uma ou mais. */
const UNIT = CARD_W + GAP;
const PAD = 17, INNER = 14;

export type Height = (o: Item, w: number) => number;
interface At { x: number; y: number }

export const byReading = <T extends At>(list: T[]) => [...list].sort((a, b) => a.y - b.y || a.x - b.x);
/** Numa coluna, um texto sem quebra de linha passaria por cima da coluna do lado. */
const wrapped = (n: Node) => { if (!isGroup(n) && n.type === "text" && !n.wrap) n.wrap = true; };
const isPin = (o: Item): o is Pin => o.type !== "stroke";

export const units = (g: { w: number }) => Math.max(1, Math.round((g.w + GAP) / UNIT));
const columns = (g: Group, cols = units(g)) => { const w = Math.floor((g.w - PAD * 2 - INNER * (cols - 1)) / cols); return { w, step: w + INNER }; };
/** Um item com largura escolhida ocupa quantas colunas precisar. Passar poucos pontos ainda cabe no vão. */
const across = (n: Node, step: number, gap: number) => (!isGroup(n) && isPin(n) && n.wide ? Math.max(1, Math.ceil((n.w + gap - 8) / step)) : 1);
/** Um grupo de dentro ocupa quantas colunas a largura dele pedir. */
const spanOf = (n: Node, g: Group, cols = units(g)) => { const { step } = columns(g, cols); return Math.max(1, Math.min(cols, isGroup(n) ? Math.round((n.w + INNER) / step) : across(n, step, INNER))); };
/** O máximo que um item pode ter de largura dentro do grupo. */
export const innerWidth = (g: Group) => g.w - PAD * 2;
/** A coluna em que o centro dele está. */
function columnOf(n: Node, g: Group, cols = units(g)) {
  const { w, step } = columns(g, cols), span = spanOf(n, g, cols), mid = (!isGroup(n) && n.type === "stroke" ? w : n.w) / 2;
  return Math.max(0, Math.min(cols - span, Math.round((n.x + mid - g.x - PAD - (span * step - INNER) / 2) / step)));
}
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** O quadro em árvore, com a ordem de leitura de antes de mexer em qualquer coisa. */
function plan(doc: Doc, height: Height) {
  for (const o of doc.items) if (!o.placed) delete o.in;
  const fresh = new Set<Item>(doc.items.filter((o) => o.type === "stroke" && o.in && !foldedOver(doc, o)));
  // O que foi solto em cima de um grupo minimizado vai para o fim dele.
  for (const n of [...doc.items, ...doc.groups]) { const g = n.in === undefined && groupOf(doc, n); if (g && g.folded !== undefined) placeInGroup(doc, n, g); }
  hold(doc);
  const back = new Map(doc.groups.map((g) => [g, g.back ?? 0]));
  for (const g of doc.groups) delete g.back;
  const hidden = new Set<Node>([...doc.groups, ...doc.items].filter((n) => foldedOver(doc, n)));
  const kids = new Map<string, Node[]>(doc.groups.map((g) => [g.id, []]));
  for (const n of [...doc.groups, ...doc.items]) if (n.in) kids.get(n.in)?.push(n);
  const foot = (n: Node) => footOf(n, isGroup(n) ? n.h : height(n, n.w));
  /**
   * O espaço de um grupo girado e minimizado é medido como se ele estivesse aberto, com o canto do nome no mesmo ponto:
   * assim abrir e minimizar não o tira do lugar.
   */
  const slot = (n: Node, tall = isGroup(n) ? n.folded || back.get(n) || n.h : 0): Box => {
    if (!isGroup(n) || !n.rot || tall === n.h) return foot(n);
    const by = keepCorner({ ...n, h: tall }, n.h);
    return footOf({ ...n, x: n.x + by.x, y: n.y + by.y }, tall);
  };
  const rounded = (b: At) => ({ x: +b.x.toFixed(4), y: +b.y.toFixed(4) }); // sem isto, uma sobra de conta troca a ordem de dois na mesma linha
  const reading = <T extends Node>(list: T[]) => { const at = new Map(list.map((n) => [n, rounded(n.rot ? slot(n) : n)])); return [...list].sort((a, b) => at.get(a)!.y - at.get(b)!.y || at.get(a)!.x - at.get(b)!.x); };
  for (const [id, list] of kids) kids.set(id, reading(list));
  const strokes = anchors(doc.items.filter((o): o is Stroke => o.type === "stroke" && o.placed && !hidden.has(o) && !fresh.has(o)),
    doc.items.filter(isPin).filter((o) => o.placed && !hidden.has(o)), doc.groups.filter((g) => !hidden.has(g)), height);

  /** Leva o grupo com tudo que está nele. */
  const move = (g: Group, x: number, y: number) => {
    const dx = x - g.x, dy = y - g.y;
    const all = (n: Node) => { n.x += dx; n.y += dy; if (isGroup(n)) kids.get(n.id)!.forEach(all); };
    if (dx || dy) all(g);
  };
  /**
   * Arruma o que está num grupo, de fora para dentro. Cada um fica na coluna em que está e sobe até encostar no de
   * cima; só quem acabou de chegar (`flow`) vai para a coluna mais curta. Devolve a altura que o grupo pede.
   */
  const fill = (g: Group, cols: number, tall: (inner: Group, need: number) => number): number => {
    const { w, step } = columns(g, cols), bottoms = Array(cols).fill(g.y + GROUP_HEAD) as number[];
    const list = kids.get(g.id)!.filter((o) => isGroup(o) || isPin(o) || fresh.has(o));
    for (const o of [...list.filter((o) => !o.flow), ...list.filter((o) => o.flow)]) {
      let span = spanOf(o, g, cols), c = columnOf(o, g, cols);
      wrapped(o);
      const top = (c: number) => Math.max(...bottoms.slice(c, c + span));
      if (isGroup(o)) {
        if (units(o) !== span) for (const k of kids.get(o.id)!) k.flow = true;
        o.w = span * step - INNER;
        o.h = o.folded !== undefined ? GROUP_HEAD : tall(o, fill(o, span, tall));
      } else if (o.type !== "stroke") o.w = o.wide ? Math.min(o.w, innerWidth(g)) : w;
      else if (o.w > w) { if (o.h) o.h = Math.round((o.h * w) / o.w); o.w = w; }
      const own = o.w, h = isGroup(o) ? o.h : Math.round(height(o, own));
      if (o.rot) {
        // Girado, pede o espaço da caixa em volta. Uma inclinação leve não ocupa outra coluna.
        const need = slot(o, isGroup(o) ? o.folded ?? h : 0);
        const wide = Math.min(cols, Math.ceil((need.w + INNER) / step - 0.35));
        if (wide > span) { span = wide; c = Math.max(0, Math.min(cols - span, Math.round((need.x + need.w / 2 - g.x - PAD - (span * step - INNER) / 2) / step))); }
      }
      if (o.flow) { c = 0; for (let k = 1; k + span <= cols; k++) if (top(k) < top(c)) c = k; }
      delete o.flow;
      const low = top(c), left = g.x + PAD + c * step;
      let x = left, y = low;
      if (o.rot) {
        const need = slot(o, isGroup(o) ? o.folded ?? h : 0);
        x = o.x + left + (span * step - INNER) / 2 - need.x - need.w / 2;
        y = o.y + low - need.y;
      }
      if (isGroup(o)) move(o, x, y);
      else Object.assign(o, { x, y });
      bottoms.fill((o.rot ? foot(o).y + foot(o).h : low + h) + INNER, c, c + span);
    }
    // Um desenho feito no fundo do grupo também conta.
    const drawn = strokes.filter((s) => s.on === g).map((s) => s.dy + height(s.stroke, s.stroke.w) + PAD);
    return Math.max(Math.max(...bottoms) - INNER + PAD - g.y, ...drawn);
  };
  /** Depois de arrumar, só o que está escondido continua com o grupo anotado. */
  const finish = () => {
    for (const { stroke, on, dx, dy } of strokes) Object.assign(stroke, { x: on.x + dx, y: on.y + dy });
    for (const n of [...doc.groups, ...doc.items]) if (!hidden.has(n)) delete n.in;
  };
  const empty = (g: Group) => !kids.get(g.id)!.some((o) => isGroup(o) || isPin(o));
  return { empty, roots: doc.groups.filter((g) => !g.in), loose: doc.items.filter((o) => o.placed && !o.in), strokes, back, move, fill, finish, foot, slot, reading };
}

/**
 * Com o "Organizar" desligado: arruma só o que está dentro de cada grupo. Grupos e cartões soltos ficam onde a
 * pessoa pôs, e a altura do grupo acompanha o conteúdo (vazio, fica como está). O que ficaria coberto por ele desce
 * o necessário. Com `grow`, o grupo não encolhe: é assim enquanto a pessoa arrasta, para ele não fugir da mão.
 */
export function tidyInside(doc: Doc, height: Height, grow = false) {
  const { empty, roots, loose, strokes, back, move, fill, finish, foot, reading } = plan(doc, height);
  /** Um grupo minimizado só ocupa o nome dele: dá para pôr outras coisas ao lado. */
  const box = (n: Node) => (isGroup(n) ? footShown(n) : foot(n));
  const held = new Set<Item>(strokes.map((s) => s.stroke));
  const around: Node[] = [...roots, ...loose.filter((o) => !held.has(o))];
  const drop = (o: Node, y: number) => { const to = o.rot ? o.y + y - box(o).y : y; if (isGroup(o)) move(o, o.x, to); else o.y = to; };
  const push = (from: Node, old: Box) => {
    const now = box(from);
    for (const o of around) {
      const was = box(o);
      if (o === from || !hits(now, was) || hits(old, was)) continue;
      drop(o, Math.ceil(now.y + now.h + GAP));
      push(o, was);
    }
  };
  const tall = (g: Group, need: number) => (grow || empty(g) ? Math.max(g.h, back.get(g)!, need) : Math.max(110, need, g.tall ?? 0));
  for (const g of reading(roots)) {
    if (g.folded !== undefined) continue;
    // Acabou de abrir: antes só o nome ocupava espaço, e o que estava ao lado dele precisa sair.
    const old = back.get(g) ? footShown(g, closedW(g)) : box(g), was = g.h;
    g.h = tall(g, fill(g, units(g), tall));
    const by = keepCorner(g, was);
    move(g, g.x + by.x, g.y + by.y);
    if (g.h > was) push(g, old);
  }
  // Dois grupos não ficam um em cima do outro: quem foi mexido por último (o fim da lista) desce.
  roots.forEach((g, i) => {
    const was = box(g);
    for (let k = 0; k < 50; k++) {
      const under = roots.slice(0, i).find((o) => hits(box(o), box(g)));
      if (!under) break;
      drop(g, Math.ceil(under.y + under.h + GAP));
    }
    if (box(g).y !== was.y) push(g, was);
  });
  // Um cartão solto ao lado de um grupo girado não pode ficar onde o grupo estaria reto: passaria a ser dele. O mesmo
  // vale para um grupo minimizado que ganhou um nome mais comprido.
  for (const o of loose) for (const g of roots) {
    if ((!g.rot && g.folded === undefined) || !isPin(o)) continue;
    const x = o.x + o.w / 2, y = o.y + Math.min(50, height(o, o.w) / 2);
    if (x >= g.x && x <= g.x + shownW(g) && y >= g.y && y <= g.y + g.h) { drop(o, Math.ceil(box(g).y + box(g).h + GAP)); }
  }
  finish();
}

/**
 * Onde um cartão ou grupo entra ao ser solto em `g`: na coluna em que está, antes do primeiro cartão que ele ainda
 * não passou da metade. `still` é o quadro arrumado sem ele, como a pessoa vê; a posição volta na ordem de `doc`.
 */
export function landing(doc: Doc, still: Doc, n: Node, g: Group, height: Height): At & { key: string } {
  const col = columnOf(n, g), span = spanOf(n, g), { step } = columns(g);
  const now = new Map<string, Node>([...doc.groups, ...doc.items].map((o) => [o.id, o]));
  const foot = (o: Node) => footOf(o, isGroup(o) ? o.h : height(o, o.w)), mine = foot(n);
  const list = byReading([...still.groups, ...still.items].filter((o) => o.id !== n.id && (isGroup(o) || isPin(o)) && groupOf(still, o)?.id === g.id));
  const next = list.find((o) => {
    const c = columnOf(o, g);
    return c < col + span && col < c + spanOf(o, g) && foot(o).y + foot(o).h / 2 > mine.y;
  });
  const y = (next ? foot(now.get(next.id)!).y - 0.5 : Math.max(g.y + GROUP_HEAD, ...list.map((o) => foot(now.get(o.id)!).y)) + 1) + n.y - mine.y;
  return { x: g.x + PAD + col * step + ((span * step - INNER) - n.w) / 2, y, key: `${g.id}/${col}/${next?.id ?? ""}` };
}

/**
 * `shape` é a proporção da tela (largura por altura): o quadro inteiro deve caber bem nela. Com `folding`, alguém só
 * abriu ou minimizou um grupo: a quantidade de colunas fica como está, e ele não sai do lugar.
 */
export function tidy(doc: Doc, height: Height, shape = 2.4, folding = false) {
  const before = [...doc.groups, ...doc.items].filter((n) => !groupOf(doc, n) && (isGroup(n) || (n.placed && isPin(n)))).map((n) => { const b = footOf(n, isGroup(n) ? n.h : height(n, n.w)); return !isGroup(n) && n.wide && !n.rot ? Math.round(b.x / UNIT) + across(n, UNIT, GAP) : Math.round((b.x + b.w + GAP) / UNIT); });
  const { roots, loose: free, strokes, move, fill, finish, foot, slot, reading } = plan(doc, height);
  const groups = reading(roots), loose = reading(free.filter(isPin));
  /** Quantas colunas pede. Girado, conta a caixa em volta. */
  const wide = (n: Node) => (n.rot ? Math.max(1, Math.ceil((slot(n, isGroup(n) ? n.folded ?? n.h : 0).w + GAP) / UNIT - (isGroup(n) ? 0.08 : 0.35))) : isGroup(n) ? units(n) : across(n, UNIT, GAP));

  // 1. Largura em colunas inteiras e altura no tamanho do conteúdo.
  for (const g of groups) {
    g.w = units(g) * UNIT - GAP;
    if (g.folded === undefined) g.h = Math.max(140, g.tall ?? 0, fill(g, units(g), (inner, need) => Math.max(100, need, inner.tall ?? 0)));
  }

  // 2. Quantas colunas: o quadro na proporção da tela.
  for (const o of loose) { if (!o.wide) o.w = CARD_W; wrapped(o); }
  const heights = new Map(loose.map((o) => [o, Math.round(foot(o).h)]));
  // Um grupo minimizado conta aberto, para abrir e fechar não mudar a quantidade de colunas.
  const inside = (g: Group): number => (g.folded ?? g.h) + doc.groups.reduce((s, o) => s + (o.in === g.id && o.folded !== undefined ? ((o.folded - GROUP_HEAD) * o.w) / g.w : 0), 0);
  const area = groups.reduce((s, g) => s + (g.rot ? wide(g) * UNIT * (foot(g).h + inside(g) - g.h + BELOW) : (g.w + GAP) * (inside(g) + BELOW)), 0) + [...heights].reduce((s, [o, h]) => s + wide(o) * UNIT * (h + GAP), 0);
  const widest = Math.max(1, ...groups.map(wide), ...loose.map(wide));
  const cols = Math.max(shape > 1 ? 4 : 2, widest, folding ? Math.max(0, ...before) : Math.round(Math.sqrt(area * shape) / UNIT));
  const bottoms = Array(cols).fill(0) as number[];

  // 3. Grupos, sempre na mesma ordem de leitura em que estavam.
  let last = { x: -1, y: 0 };
  for (const g of groups) {
    const u = wide(g), b = slot(g, g.folded ?? g.h);
    let best = { c: 0, y: Infinity };
    for (let c = 0; c + u <= cols; c++) {
      const low = Math.max(last.y, ...bottoms.slice(c, c + u));
      const y = low === last.y && c * UNIT < last.x ? low + 1 : low;
      if (y < best.y) best = { c, y };
    }
    last = { x: best.c * UNIT, y: best.y };
    move(g, g.rot ? g.x + last.x + (u * UNIT - GAP) / 2 - b.x - b.w / 2 : last.x, last.y + g.y - b.y);
    bottoms.fill((g.rot ? foot(g).y + foot(g).h : last.y + g.h) + BELOW, best.c, best.c + u);
  }

  // 4. O que está solto vai sempre para a coluna mais curta.
  let prior = { c: -1, y: 0 };
  for (const o of loose) {
    const u = wide(o);
    // Nunca acima do anterior: depois de um item largo, isso mudaria a ordem de leitura e tudo trocaria de lugar na próxima vez.
    const tops = bottoms.slice(0, cols - u + 1).map((_, c) => { const low = Math.max(prior.y, ...bottoms.slice(c, c + u)); return low === prior.y && c < prior.c ? low + 1 : low; });
    const y = Math.min(...tops), c = tops.indexOf(y);
    prior = { c, y };
    Object.assign(o, { x: c * UNIT + (o.rot ? (u * UNIT - GAP - o.w) / 2 : 0), y: y + (o.rot ? o.y - foot(o).y : 0) });
    bottoms.fill(y + heights.get(o)! + GAP, c, c + u);
  }
  finish();

  // 5. Desenhos soltos ficam abaixo de tudo, juntos: um esquema de vários traços não se desfaz.
  const held = new Set(strokes.map((s) => s.stroke));
  const drawn = free.filter((o): o is Stroke => o.type === "stroke" && !held.has(o));
  if (drawn.length) {
    const x = Math.min(...drawn.map((o) => o.x)), y = Math.min(...drawn.map((o) => o.y)), low = Math.max(...bottoms);
    for (const o of drawn) { o.x -= x; o.y += low - y; }
  }
}

/** Um desenho feito em cima de um cartão, nota ou grupo acompanha ele. */
function anchors(strokes: Stroke[], pins: Pin[], groups: Group[], height: Height) {
  if (!strokes.length) return [];
  const boxes = [...pins.map((on) => ({ on: on as Node, x: on.x, y: on.y, w: on.w, h: height(on, on.w) })), ...groups.sort((a, b) => a.w * a.h - b.w * b.h).map((on) => ({ on: on as Node, x: on.x, y: on.y, w: shownW(on), h: on.h }))];
  return strokes.flatMap((stroke) => {
    const x = stroke.x + stroke.w / 2, y = stroke.y + strokeHeight(stroke) / 2;
    const b = boxes.find((o) => !(stroke.in === "" && (isGroup(o.on) || o.on.in)) && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
    return b ? [{ stroke, on: b.on, dx: stroke.x - b.x, dy: stroke.y - b.y }] : [];
  });
}
