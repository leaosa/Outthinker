/**
 * "Organizar": encaixa tudo em colunas, como os pins do Pinterest. Só contas, sem tela.
 *
 * Os grupos vêm primeiro e o que está solto preenche as colunas abaixo, na ordem de leitura (de cima para baixo, da
 * esquerda para a direita). Dentro de um grupo, cada cartão fica na coluna em que a pessoa pôs: mover um não troca
 * os outros de coluna. Organizar de novo sem mudar nada não mexe em nada.
 *
 * O que a pessoa pôs à mão (`own`) vale mais que a grade: fica onde está, e as colunas desviam dele.
 */
import { CARD_W, closedW, foldedOver, footOf, GROUP_HEAD, groupOf, hold, isGroup, placeInGroup, shownW, strokeHeight, type Box, type Doc, type Group, type Item, type Node, type Pin, type Stroke } from "./model";
import { footShown, keepCorner } from "./pose";

const GAP = 20;
/** Entre um grupo e o de baixo sobra espaço para o nome dele, que cresce quando o quadro está afastado. */
const BELOW = 68;
/** Uma coluna do quadro. Um grupo ocupa uma ou mais. */
const UNIT = CARD_W + GAP;
const PAD = 17, INNER = 14;
/** Menos que isto entre a grade e algo posto à mão já conta como encostado. */
const NEAR = 6;

export type Height = (o: Item, w: number) => number;
interface At { x: number; y: number }

export const byReading = <T extends At>(list: T[]) => [...list].sort((a, b) => a.y - b.y || a.x - b.x);
/** Numa coluna, um texto sem quebra de linha passaria por cima da coluna do lado. */
const wrapped = (n: Node) => { if (!isGroup(n) && n.type === "text" && !n.wrap) n.wrap = true; };
const isPin = (o: Item): o is Pin => o.type !== "stroke";

/** A largura que a pessoa deu ao grupo, sem o que ele cresceu para caber algo posto à mão. */
const baseW = (g: { w: number; base?: number }) => g.base ?? g.w;
export const units = (g: { w: number; base?: number }) => Math.max(1, Math.round((baseW(g) + GAP) / UNIT));
const columns = (g: Group, cols = units(g)) => { const w = Math.floor((baseW(g) - PAD * 2 - INNER * (cols - 1)) / cols); return { w, step: w + INNER }; };
/** Algo com largura escolhida ocupa quantas colunas precisar. Passar poucos pontos ainda cabe no vão. */
const across = (n: Node, step: number, gap: number, w = n.w) => ((isGroup(n) || isPin(n)) && n.wide ? Math.max(1, Math.ceil((w + gap - 8) / step)) : 1);
/** Um grupo de dentro ocupa quantas colunas a largura dele pedir. */
const spanOf = (n: Node, g: Group, cols = units(g)) => { const { step } = columns(g, cols); return Math.max(1, Math.min(cols, isGroup(n) && !n.wide ? Math.round((baseW(n) + INNER) / step) : across(n, step, INNER, isGroup(n) ? baseW(n) : n.w))); };
/** A coluna em que o centro dele está. */
function columnOf(n: Node, g: Group, cols = units(g)) {
  const { w, step } = columns(g, cols), span = spanOf(n, g, cols), mid = (isGroup(n) ? baseW(n) : n.type === "stroke" ? w : n.w) / 2;
  return Math.max(0, Math.min(cols - span, Math.round((n.x + mid - g.x - PAD - (span * step - INNER) / 2) / step)));
}
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** A primeira altura, daqui para baixo, em que a caixa não encosta em nada posto à mão. */
function clear(b: Box, fixed: (Box & { gap: number })[]): number {
  for (let y = b.y; ; ) {
    const f = fixed.find((o) => hits({ x: b.x - NEAR, y: y - NEAR, w: b.w + NEAR * 2, h: b.h + NEAR * 2 }, o));
    if (!f) return y;
    y = f.y + f.h + f.gap;
  }
}
/** O grupo fica com a largura escolhida, ou com a que o conteúdo posto à mão pede. */
function setW(g: Group, need: number) {
  const base = baseW(g);
  g.w = Math.max(base, Math.ceil(need));
  if (g.w > base) g.base = base;
  else delete g.base;
}

/** O quadro em árvore, com a ordem de leitura de antes de mexer em qualquer coisa. */
function plan(doc: Doc, height: Height) {
  for (const o of doc.items) if (!o.placed) { delete o.in; delete o.own; }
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
  const shift = (n: Node, dx: number, dy: number) => { if (isGroup(n)) move(n, n.x + dx, n.y + dy); else { n.x += dx; n.y += dy; } };
  /**
   * Os que foram postos à mão ficam onde estão. Só se um encostar no outro (um cartão cresceu, um grupo abriu) o de
   * baixo desce e o do lado vai para o lado; o que acabou de ser solto não cede. Devolve o espaço de cada um.
   */
  const settle = (list: Node[], gap: (n: Node) => number, from?: At) => {
    const fixed: (Box & { gap: number })[] = [];
    for (const o of [...list.filter((n) => n.drop), ...list.filter((n) => !n.drop)]) {
      const b = foot(o);
      let x = from ? Math.max(from.x, b.x) : b.x, y = from ? Math.max(from.y, b.y) : b.y;
      for (let f; (f = fixed.find((f) => hits(f, { ...b, x, y }))); ) {
        // Quem está ao lado vai para o lado: uma fileira continua uma fileira.
        if (x > f.x && f.x + f.w - x < f.y + f.h - y) x = Math.ceil(f.x + f.w + f.gap);
        else y = Math.ceil(f.y + f.h + f.gap);
      }
      if (x !== b.x || y !== b.y) shift(o, x - b.x, y - b.y);
      fixed.push({ ...b, x, y, gap: gap(o) });
    }
    return fixed;
  };
  /**
   * Arruma o que está num grupo, de fora para dentro. Cada um fica na coluna em que está e sobe até encostar no de
   * cima; só quem acabou de chegar (`flow`) vai para a coluna mais curta. Devolve o tamanho que o grupo pede.
   */
  const fill = (g: Group, cols: number, tall: (inner: Group, need: number) => number): { w: number; h: number } => {
    const { w, step } = columns(g, cols), bottoms = Array(cols).fill(g.y + GROUP_HEAD) as number[];
    const list = kids.get(g.id)!.filter((o) => isGroup(o) || isPin(o) || fresh.has(o));
    const own = list.filter((o) => o.own && !o.flow), wider: number[] = [];
    own.forEach(wrapped);
    for (const o of own) if (isGroup(o) && o.folded === undefined) {
      const was = { w: o.w, h: o.h }, need = fill(o, units(o), tall);
      setW(o, need.w);
      o.h = tall(o, need.h);
      const by = keepCorner(o, was.h, was.w);
      shift(o, by.x, by.y);
    }
    const fixed = settle(own, () => INNER, { x: g.x + PAD, y: g.y + GROUP_HEAD });
    const rest = list.filter((o) => !own.includes(o));
    for (const o of [...rest.filter((o) => !o.flow), ...rest.filter((o) => o.flow)]) {
      let span = spanOf(o, g, cols), c = columnOf(o, g, cols);
      wrapped(o);
      const top = (c: number) => Math.max(...bottoms.slice(c, c + span));
      if (isGroup(o)) {
        if (!o.wide && units(o) !== span) for (const k of kids.get(o.id)!) k.flow = !k.own;
        if (o.folded === undefined || !o.base) { o.w = o.wide ? baseW(o) : span * step - INNER; delete o.base; }
        if (o.folded !== undefined) o.h = GROUP_HEAD;
        else {
          const need = fill(o, o.wide ? units(o) : span, tall);
          setW(o, need.w);
          o.h = tall(o, need.h);
        }
        // Algo posto à mão o deixou mais largo: ele ocupa as colunas que precisar.
        if (o.base) { span = Math.min(cols, Math.ceil((o.w + INNER) / step)); c = Math.min(c, cols - span); }
      } else if (o.type !== "stroke") { if (!o.wide) o.w = w; }
      else if (o.w > w) { if (o.h) o.h = Math.round((o.h * w) / o.w); o.w = w; }
      const h = isGroup(o) ? o.h : Math.round(height(o, o.w));
      if (o.rot) {
        // Girado, pede o espaço da caixa em volta. Uma inclinação leve não ocupa outra coluna.
        const need = slot(o, isGroup(o) ? o.folded ?? h : 0);
        const wide = Math.min(cols, Math.ceil((need.w + INNER) / step - 0.35));
        if (wide > span) { span = wide; c = Math.max(0, Math.min(cols - span, Math.round((need.x + need.w / 2 - g.x - PAD - (span * step - INNER) / 2) / step))); }
      }
      // Um grupo minimizado já conta a altura de aberto, para abrir não o tirar do lugar.
      const room = o.rot ? slot(o, isGroup(o) ? o.folded ?? h : 0).h : isGroup(o) ? o.folded ?? h : h;
      const free = (c: number) => clear({ x: g.x + PAD + c * step, y: top(c), w: span * step - INNER, h: room }, fixed);
      if (o.flow) { c = 0; for (let k = 1; k + span <= cols; k++) if (free(k) < free(c)) c = k; }
      delete o.flow;
      const low = free(c), left = g.x + PAD + c * step;
      let x = left, y = low;
      if (o.rot) {
        const need = slot(o, isGroup(o) ? o.folded ?? h : 0);
        x = o.x + left + (span * step - INNER) / 2 - need.x - need.w / 2;
        y = o.y + low - need.y;
      }
      if (isGroup(o)) move(o, x, y);
      else Object.assign(o, { x, y });
      bottoms.fill((o.rot ? foot(o).y + foot(o).h : low + h) + INNER, c, c + span);
      if (isGroup(o) || (isPin(o) && o.wide)) wider.push(left + o.w); // mais largo que o grupo: o grupo acompanha
    }
    // Um desenho feito no fundo do grupo também conta.
    const drawn = strokes.filter((s) => s.on === g).map((s) => s.dy + height(s.stroke, s.stroke.w) + PAD);
    return {
      w: Math.max(0, ...wider, ...fixed.map((b) => b.x + b.w)) + PAD - g.x,
      h: Math.max(Math.max(...bottoms) - INNER + PAD - g.y, ...fixed.map((b) => Math.ceil(+(b.y + b.h - g.y).toFixed(4)) + PAD), ...drawn),
    };
  };
  /** Depois de arrumar, só o que está escondido continua com o grupo anotado. */
  const finish = () => {
    for (const { stroke, on, dx, dy } of strokes) Object.assign(stroke, { x: on.x + dx, y: on.y + dy });
    for (const n of [...doc.groups, ...doc.items]) { delete n.drop; if (!hidden.has(n)) delete n.in; }
  };
  const empty = (g: Group) => !kids.get(g.id)!.some((o) => isGroup(o) || isPin(o));
  return { empty, roots: doc.groups.filter((g) => !g.in), loose: doc.items.filter((o) => o.placed && !o.in), strokes, back, move, settle, fill, finish, foot, slot, reading };
}

/**
 * Com o "Organizar" desligado: arruma só o que está dentro de cada grupo. Grupos e cartões soltos ficam onde a
 * pessoa pôs, e o tamanho do grupo acompanha o conteúdo (vazio, fica como está). O que ficaria coberto por ele desce
 * o necessário. Com `grow`, o grupo não encolhe: é assim enquanto a pessoa arrasta, para ele não fugir da mão.
 */
export function tidyInside(doc: Doc, height: Height, grow = false) {
  const { empty, roots, loose, strokes, back, move, fill, finish, foot, reading } = plan(doc, height);
  /** Um grupo minimizado só ocupa o nome dele: dá para pôr outras coisas ao lado. */
  const box = (n: Node) => (isGroup(n) ? footShown(n) : foot(n));
  const held = new Set<Item>(strokes.map((s) => s.stroke));
  const around: Node[] = [...roots, ...loose.filter((o) => !held.has(o))];
  const drop = (o: Node, y: number) => { const to = o.rot ? o.y + y - box(o).y : y; if (isGroup(o)) move(o, o.x, to); else o.y = to; };
  const push = (from: Node, old: Box, below = false) => {
    const now = box(from);
    for (const o of around) {
      const was = box(o);
      if (o === from || !hits(now, was) || hits(old, was)) continue;
      // O grupo alargou e o outro estava ao lado: vai para o lado, para uma fileira continuar uma fileira.
      if (!below && was.x >= old.x + old.w) { const dx = Math.ceil(now.x + now.w + GAP - was.x); if (isGroup(o)) move(o, o.x + dx, o.y); else o.x += dx; }
      else drop(o, Math.ceil(now.y + now.h + GAP));
      push(o, was);
    }
  };
  const tall = (g: Group, need: number) => (grow || empty(g) ? Math.max(g.h, back.get(g)!, need) : Math.max(g.tall ?? 110, need));
  for (const g of reading(roots)) {
    if (g.folded !== undefined) continue;
    // Acabou de abrir: antes só o nome ocupava espaço, e o que estava ao lado dele precisa descer.
    const opened = !!back.get(g), old = opened ? footShown(g, closedW(g)) : box(g), was = g.h, wide = g.w, need = fill(g, units(g), tall);
    setW(g, grow ? Math.max(wide, need.w) : need.w);
    g.h = tall(g, need.h);
    const by = keepCorner(g, was, wide);
    move(g, g.x + by.x, g.y + by.y);
    if (g.h > was || g.w > wide) push(g, old, opened);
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

/** Perto assim de um vizinho, o cartão se alinha com ele; perto assim do lugar dele na grade, volta para ela. */
const PULL = 14, SLOT = 24;
export interface Spot extends At {
  /** Posto à mão (e não numa vaga da grade). */
  own: boolean;
  /** Os da mesma fileira: ficam também, para ela não se desfazer quando a grade mudar. */
  mates: string[];
  key: string;
}
/**
 * Onde algo fica ao ser solto num grupo ou, sem `g`, no quadro: exatamente ali, alinhado com os vizinhos se o ímã
 * estiver ligado e sem cobrir ninguém (encosta do lado mais perto). Só vai para a grade quando cai em cima de um
 * cartão dela, entrando na fila, ou na própria vaga. `still` é o quadro arrumado sem ele; `also`, o que cai junto.
 */
export function spot(doc: Doc, still: Doc, n: Node, g: Group | null, height: Height, magnet = true, also: Box[] = []): Spot {
  const foot = (o: Node) => footOf(o, isGroup(o) ? o.h : height(o, o.w)), gap = g ? INNER : GAP, at = foot(n), b = { ...at };
  const near = [...still.groups, ...still.items].filter((o) => o.id !== n.id && (isGroup(o) || (o.placed && isPin(o))) && !foldedOver(still, o) && (groupOf(still, o)?.id ?? "") === (g?.id ?? "")).map((o) => ({ o, b: foot(o) }));
  /** Cai mesmo em cima dele, e não só encosta de lado. */
  const onto = ({ o, b: s }: { o: Node; b: Box }) => !o.own && hits(b, s) && Math.min(b.x + b.w, s.x + s.w) - Math.max(b.x, s.x) > Math.min(b.w, s.w) / 2;
  const min = g ? { x: g.x + PAD, y: g.y + GROUP_HEAD } : { x: -Infinity, y: -Infinity };
  if (g) {
    const grid = (): Spot => ({ ...landing(doc, still, n, g, height), own: false, mates: [] });
    if (near.some(onto)) return grid();
    const col = columnOf(n, g), span = spanOf(n, g), { step } = columns(g), x = min.x + col * step;
    const above = near.filter(({ o, b: s }) => !o.own && s.x < x + span * step - INNER && s.x + s.w > x && s.y < b.y).map(({ b: s }) => s.y + s.h + INNER);
    const y = Math.max(min.y, ...above);
    if (magnet && Math.abs(b.x - x) <= SLOT && Math.abs(b.y - y) <= SLOT && ![...near.filter(({ o }) => o.own).map((s) => s.b), ...also].some((s) => hits(s, { ...b, x, y }))) return grid();
  }
  const keep = () => { b.x = Math.max(min.x, b.x); b.y = Math.max(min.y, b.y); };
  keep();
  const cost = { x: 1, y: 1 };
  const around = [...near.filter((s) => !onto(s)).map((s) => s.b), ...also];
  if (magnet) {
    const pull = (from: number, to: number[], reach = PULL) => to.reduce((best, v) => (Math.abs(v - from) < Math.abs(best - from) ? v : best), from + reach + 1);
    const beside = around.filter((s) => s.y < b.y + b.h && s.y + s.h > b.y), over = around.filter((s) => s.x < b.x + b.w && s.x + s.w > b.x);
    const step = g ? columns(g).step : UNIT, left = g ? min.x : 0;
    const row = pull(b.y, beside.map((s) => s.y), SLOT); // ao lado de alguém, entra na fileira dele com mais folga
    const y = Math.abs(row - b.y) <= SLOT ? row : pull(b.y, [...around.map((s) => s.y), ...over.flatMap((s) => [s.y + s.h + gap, s.y - gap - b.h])]);
    const x = pull(b.x, [...around.map((s) => s.x), left + Math.round((b.x - left) / step) * step, ...beside.flatMap((s) => [s.x + s.w + gap, s.x - gap - b.w])]);
    if (y === row || Math.abs(y - b.y) <= PULL) { b.y = y; if (around.some((s) => s.y === y)) cost.y = 4; } // já na linha de um vizinho: melhor ir para o lado que sair dela
    if (Math.abs(x - b.x) <= PULL) { b.x = x; if (around.some((s) => s.x === x)) cost.x = 4; }
    keep();
  }
  if (around.some((s) => hits(b, s))) {
    // O espaço livre mais perto, encostado em algum vizinho.
    const far = (s: Box) => Math.max(0, s.x - b.x - b.w, b.x - s.x - s.w) + Math.max(0, s.y - b.y - b.h, b.y - s.y - s.h);
    const close = [...around].sort((p, q) => far(p) - far(q)).slice(0, 24);
    let best = Infinity, to: At = b;
    for (const x of [b.x, ...close.flatMap((s) => [s.x + s.w + gap, s.x - gap - b.w])]) for (const y of [b.y, ...close.flatMap((s) => [s.y + s.h + gap, s.y - gap - b.h])]) {
      const d = Math.abs(x - b.x) * cost.x + Math.abs(y - b.y) * cost.y;
      if (d < best && x >= min.x && y >= min.y && !around.some((s) => hits({ ...b, x, y }, s))) { best = d; to = { x, y }; }
    }
    Object.assign(b, { x: to.x, y: to.y });
  }
  const row = [{ x: b.x, w: b.w }], mates: string[] = [];
  for (let found = true; found; ) {
    found = false;
    for (const { o, b: s } of near) {
      if (o.own || mates.includes(o.id) || Math.abs(s.y - b.y) > 1 || !row.some((r) => s.x < r.x + r.w + gap * 3 && r.x < s.x + s.w + gap * 3) || hits(b, s)) continue;
      mates.push(o.id); row.push(s); found = true;
    }
  }
  return { x: n.x + b.x - at.x, y: n.y + b.y - at.y, own: true, mates, key: `${g?.id ?? ""}/${Math.round(b.x / NEAR)}/${Math.round(b.y / NEAR)}` };
}

/**
 * `shape` é a proporção da tela (largura por altura): o quadro inteiro deve caber bem nela. Com `folding`, alguém só
 * abriu ou minimizou um grupo: a quantidade de colunas fica como está, e ele não sai do lugar.
 */
export function tidy(doc: Doc, height: Height, shape = 2.4, folding = false) {
  const before = [...doc.groups, ...doc.items].filter((n) => !groupOf(doc, n) && !n.own && (isGroup(n) || (n.placed && isPin(n)))).map((n) => { const b = footOf(n, isGroup(n) ? n.h : height(n, n.w)); return n.wide && !n.rot ? Math.round(b.x / UNIT) + across(n, UNIT, GAP) : Math.round((b.x + b.w + GAP) / UNIT); });
  const { roots, loose: free, strokes, move, settle, fill, finish, foot, slot, reading } = plan(doc, height);
  const groups = reading(roots), loose = reading(free.filter(isPin));
  /** Quantas colunas pede. Girado, conta a caixa em volta. */
  const wide = (n: Node) => (n.rot ? Math.max(1, Math.ceil((slot(n, isGroup(n) ? n.folded ?? n.h : 0).w + GAP) / UNIT - (isGroup(n) ? 0.08 : 0.35))) : isGroup(n) && !n.wide ? Math.max(1, Math.round((n.w + GAP) / UNIT)) : across(n, UNIT, GAP));

  // 1. Largura em colunas inteiras e altura no tamanho do conteúdo.
  for (const g of groups) {
    if (!g.own && (g.folded === undefined || !g.base)) { g.w = g.wide ? baseW(g) : units(g) * UNIT - GAP; delete g.base; }
    if (g.folded !== undefined) continue;
    const was = { w: g.w, h: g.h }, need = fill(g, units(g), (inner, need) => Math.max(inner.tall ?? 100, need));
    setW(g, g.own || g.wide || need.w <= g.w ? need.w : Math.ceil((need.w + GAP) / UNIT) * UNIT - GAP);
    g.h = Math.max(g.tall ?? 140, need.h);
    if (g.own) { const by = keepCorner(g, was.h, was.w); move(g, g.x + by.x, g.y + by.y); }
  }

  // 2. Quantas colunas: o quadro na proporção da tela.
  for (const o of loose) { if (!o.wide && !o.own) o.w = CARD_W; wrapped(o); }
  const heights = new Map(loose.map((o) => [o, Math.round(foot(o).h)]));
  // Um grupo minimizado conta aberto, para abrir e fechar não mudar a quantidade de colunas.
  const inside = (g: Group): number => (g.folded ?? g.h) + doc.groups.reduce((s, o) => s + (o.in === g.id && o.folded !== undefined ? ((o.folded - GROUP_HEAD) * o.w) / g.w : 0), 0);
  const area = groups.reduce((s, g) => s + (g.rot ? wide(g) * UNIT * (foot(g).h + inside(g) - g.h + BELOW) : (g.w + GAP) * (inside(g) + BELOW)), 0) + [...heights].reduce((s, [o, h]) => s + wide(o) * UNIT * (h + GAP), 0);
  const widest = Math.max(1, ...groups.map(wide), ...loose.map(wide));
  const cols = Math.max(shape > 1 ? 4 : 2, widest, folding ? Math.max(0, ...before) : Math.round(Math.sqrt(area * shape) / UNIT));
  const bottoms = Array(cols).fill(0) as number[];

  // 3. O que foi posto à mão não sai do lugar. Depois os grupos, sempre na mesma ordem de leitura em que estavam.
  const fixed = settle(reading([...groups, ...loose].filter((n) => n.own)), (n) => (isGroup(n) ? BELOW : GAP));
  let last = { x: -1, y: 0 };
  for (const g of groups) {
    if (g.own) continue;
    const u = wide(g), b = slot(g, g.folded ?? g.h), room = g.rot ? b.h : g.folded ?? g.h;
    let best = { c: 0, y: Infinity };
    for (let c = 0; c + u <= cols; c++) {
      const low = Math.max(last.y, ...bottoms.slice(c, c + u));
      const y = clear({ x: c * UNIT, y: low === last.y && c * UNIT < last.x ? low + 1 : low, w: u * UNIT - GAP, h: room }, fixed);
      if (y < best.y) best = { c, y };
    }
    last = { x: best.c * UNIT, y: best.y };
    move(g, g.rot ? g.x + last.x + (u * UNIT - GAP) / 2 - b.x - b.w / 2 : last.x, last.y + g.y - b.y);
    bottoms.fill((g.rot ? foot(g).y + foot(g).h : last.y + g.h) + BELOW, best.c, best.c + u);
  }

  // 4. O que está solto vai sempre para a coluna mais curta.
  let prior = { c: -1, y: 0 };
  for (const o of loose) {
    if (o.own) continue;
    const u = wide(o), h = heights.get(o)!;
    // Nunca acima do anterior: depois de um item largo, isso mudaria a ordem de leitura e tudo trocaria de lugar na próxima vez.
    const tops = bottoms.slice(0, cols - u + 1).map((_, c) => { const low = Math.max(prior.y, ...bottoms.slice(c, c + u)); return clear({ x: c * UNIT, y: low === prior.y && c < prior.c ? low + 1 : low, w: u * UNIT - GAP, h }, fixed); });
    const y = Math.min(...tops), c = tops.indexOf(y);
    prior = { c, y };
    Object.assign(o, { x: c * UNIT + (o.rot ? (u * UNIT - GAP - o.w) / 2 : 0), y: y + (o.rot ? o.y - foot(o).y : 0) });
    bottoms.fill(y + h + GAP, c, c + u);
  }
  finish();

  // 5. Desenhos soltos ficam abaixo de tudo, juntos: um esquema de vários traços não se desfaz.
  const held = new Set(strokes.map((s) => s.stroke));
  const drawn = free.filter((o): o is Stroke => o.type === "stroke" && !held.has(o) && !o.own);
  if (drawn.length) {
    const x = Math.min(...drawn.map((o) => o.x)), y = Math.min(...drawn.map((o) => o.y)), low = Math.max(...bottoms, ...fixed.map((b) => Math.ceil(b.y + b.h + b.gap)));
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
