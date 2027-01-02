/**
 * O quadro: grupos e itens (vídeo, página, nota, texto, imagem e desenho). Aqui só há dados e contas, sem tela.
 *
 * Campos e tipos que esta versão não conhece são mantidos como vieram, e um arquivo de versão mais nova
 * nunca é sobrescrito. A ordem da lista de itens é a ordem de empilhar: o último fica por cima.
 */
import type { Tint } from "./tint";
import { keepCorner } from "./pose";

export const FORMAT = "outthinker";
export const FORMAT_VERSION = 1;

export interface Moment { t: number; label: string }
/** Recorte em frações (0 a 1) da imagem original. */
export interface Crop { x: number; y: number; w: number; h: number }
export type Font = "hand" | "normal" | "code";
export type Brush = "caneta" | "marcador" | "marca-texto";

interface Base {
  id: string;
  addedAt: string;
  /** false = ainda está em "Para organizar". */
  placed: boolean;
  x: number;
  y: number;
  w: number;
  /** Altura escolhida pela pessoa. Sem ela, vale a do conteúdo. Um texto maior que ela continua inteiro. */
  h?: number;
  /** A largura foi escolhida pela pessoa: as colunas não mexem nela (ver tidy.ts). */
  wide?: boolean;
  /** Giro em graus. */
  rot?: number;
  /** Grupo onde está, guardado só enquanto ele (ou um grupo em volta) está minimizado: aí a posição não diz nada. */
  in?: string;
  /** Acabou de chegar ao grupo sem lugar escolhido: vai para a coluna mais curta quando o quadro for arrumado. */
  flow?: boolean;
  /** Posto à mão: fica exatamente onde a pessoa deixou, e a grade dos outros se ajeita em volta (ver tidy.ts). */
  own?: boolean;
  /** Acabou de ser solto: se encostar em outro posto à mão, é o outro que desce. */
  drop?: boolean;
}
export interface Video extends Base { type: "video"; yt: string; title: string; channel: string; why: string; moments: Moment[];
  /** Descrição, palavras-chave e gênero dados pelo YouTube: ajudam a escolher a categoria. */
  about?: string; genre?: string }
export interface Page extends Base { type: "page"; url: string; title: string; desc: string; site: string; image?: string; why: string }
export interface Note extends Base { type: "note"; text: string; color: string }
export interface Text extends Base { type: "text"; md: string; font: Font; color: string; size: number; wrap: boolean;
  /** Trechos de `md` com cor própria (ver tint.ts). */
  tints?: Tint[] }
export interface Picture extends Base {
  type: "image";
  /** Arquivo em `media/`. */
  src: string;
  /** Tamanho original, para reservar o espaço antes de a imagem carregar. */
  nw: number;
  nh: number;
  /** Cor média, mostrada enquanto a imagem carrega. */
  tint: string;
  animated?: boolean;
  paused?: boolean;
  crop?: Crop;
  /** Esticada com Shift: `h` vale. Sem isto, a altura é sempre a da proporção da imagem, que nunca é cortada. */
  stretch?: boolean;
  why: string;
}
export interface Ink { points: number[][]; color: string; size: number; brush: Brush }
/** Um desenho: um ou mais traços, com pontos ([x, y, pressão]) relativos ao canto. `bw` e `bh` são o tamanho sem escala. */
export interface Stroke extends Base { type: "stroke"; paths: Ink[]; bw: number; bh: number }

export type Item = Video | Page | Note | Text | Picture | Stroke;
export type Pin = Exclude<Item, Stroke>;
export interface Group { id: string; name: string; color: string; x: number; y: number; w: number; h: number;
  /** Minimizado: só o cabeçalho aparece. Guarda a altura que ele volta a ter. */
  folded?: number;
  /** Altura escolhida pela pessoa: o grupo só passa dela quando o conteúdo pede. */
  tall?: number;
  /** Giro em graus, em volta do centro, com tudo que está dentro (ver pose.ts). */
  rot?: number;
  /** Acabou de abrir: a altura a que volta quando o quadro for arrumado. */
  back?: number;
  /** Largura escolhida, com que as colunas são contadas. Só existe enquanto algo posto à mão deixa o grupo mais largo que ela. */
  base?: number;
  /** A largura foi escolhida pela pessoa: as colunas não a arredondam. */
  wide?: boolean;
  in?: string;
  flow?: boolean;
  own?: boolean;
  drop?: boolean }
export type Node = Item | Group;
export const isGroup = (n: Node): n is Group => !("type" in n);

export interface Doc {
  format: typeof FORMAT;
  formatVersion: number;
  name?: string;
  /** Mantém tudo em colunas a cada mudança (ver tidy.ts). */
  auto?: boolean;
  view: { x: number; y: number; scale: number };
  groups: Group[];
  items: Item[];
  /** O que foi apagado, do mais novo para o mais antigo. Fica até a pessoa esvaziar e não vai na cópia em arquivo. */
  trash?: Trashed[];
}
export interface Trashed {
  id: string;
  at: string;
  /** O item ou grupo apagado. O resto estava dentro dele. */
  root: string;
  /** O grupo de onde saiu, e onde ele estava. */
  home?: { id: string; x: number; y: number };
  groups: Group[];
  items: Item[];
}

export const CARD_W = 220;
export const GROUP_W = 460;
export const GROUP_HEAD = 47;
const GAP = 14;

/** Cores dos grupos: fundo claro e texto escuro da mesma família. */
export const GROUP_COLORS: Record<string, [string, string]> = {
  laranja: ["#fbeedd", "#8f5310"],
  roxo: ["#e9e7fb", "#4b47b5"],
  verde: ["#e2efe8", "#23634a"],
  rosa: ["#fae6ec", "#9c2f55"],
  azul: ["#e1edf8", "#235a8c"],
  cinza: ["#ececea", "#55534e"],
};
export const groupColor = (g: Pick<Group, "color">) => GROUP_COLORS[g.color] ?? GROUP_COLORS.cinza;
/** A cor menos usada no quadro. O cinza fica para quem escolher. */
export const nextColor = (doc: Doc) => {
  const uses = (c: string) => doc.groups.filter((g) => g.color === c).length;
  return Object.keys(GROUP_COLORS).slice(0, 5).reduce((a, b) => (uses(b) < uses(a) ? b : a));
};
export const NOTE_COLORS: Record<string, string> = {
  amarelo: "#fff3b8", branco: "#ffffff", roxo: "#e9e7fb", verde: "#dcefe3", rosa: "#fae0e8",
};
export const INKS: [string, string][] = [
  ["Preto", "#1e1e1e"], ["Vermelho", "#e03131"], ["Laranja", "#f08c00"], ["Verde", "#2f9e44"],
  ["Azul", "#1971c2"], ["Roxo", "#9c36b5"], ["Amarelo", "#ffd43b"], ["Branco", "#ffffff"],
];

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

export function emptyDoc(): Doc {
  return { format: FORMAT, formatVersion: FORMAT_VERSION, view: { x: 72, y: 86, scale: 1 }, groups: [], items: [] };
}
export const boardName = (b: { name?: string }) => b.name || "Meu quadro";

/** Antes, uma altura escolhida cortava a imagem. Agora ela volta inteira, dentro do espaço que ocupava. */
function uncut(o: Picture) {
  if (!o.h || o.stretch) return;
  const c = o.crop ?? { w: 1, h: 1 }, room = o.h;
  delete o.h;
  const full = heightOf(o);
  if (full > room) o.w = Math.max(24, Math.round(o.w - ((full - room) * o.nw * c.w) / (o.nh * c.h || 1)));
  o.wide = true;
}

/** Confere o arquivo salvo. Lança erro se não for um quadro deste app ou se for de versão mais nova. */
export function checkDoc(value: unknown): Doc {
  const d = value as Partial<Doc> | null;
  if (!d || typeof d !== "object" || d.format !== FORMAT || typeof d.formatVersion !== "number") throw new Error("Este arquivo não é um quadro.");
  if (d.formatVersion > FORMAT_VERSION) throw new Error("Este quadro é de uma versão mais nova do app.");
  const doc = { ...emptyDoc(), ...d } as Doc;
  if (!Array.isArray(doc.groups) || !Array.isArray(doc.items)) throw new Error("Este arquivo está danificado.");
  for (const o of doc.items) if (o.type === "image") uncut(o);
  if (doc.trash) doc.trash = Array.isArray(doc.trash) ? doc.trash.filter((t) => Array.isArray(t?.groups) && Array.isArray(t.items) && rootOf(t)) : [];
  return doc;
}
export const parseDoc = (json: string) => checkDoc(JSON.parse(json));

const base = (w: number): Base => ({ id: newId(), addedAt: new Date().toISOString(), placed: false, x: 0, y: 0, w });
export const newVideo = (yt: string, extra: Partial<Video> = {}): Video => ({ ...base(CARD_W), type: "video", yt, title: "", channel: "", why: "", moments: [], ...extra });
export const newPage = (url: string, extra: Partial<Page> = {}): Page => ({ ...base(CARD_W), type: "page", url, title: "", desc: "", site: hostOf(url), why: "", ...extra });
export const newNote = (extra: Partial<Note> = {}): Note => ({ ...base(CARD_W), type: "note", text: "", color: "amarelo", ...extra });
export const newText = (extra: Partial<Text> = {}): Text => ({ ...base(CARD_W), type: "text", md: "", font: "hand", color: "#1e1e1e", size: 17, wrap: true, ...extra });
export const newPicture = (src: string, nw: number, nh: number, extra: Partial<Picture> = {}): Picture => ({ ...base(CARD_W), type: "image", src, nw, nh, tint: "#e4e4e8", why: "", ...extra });

/** Monta um desenho a partir de traços com pontos do quadro. */
export function newStroke(inks: Ink[]): Stroke {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { points, size } of inks) {
    const pad = size * 2.2; // metade da largura do marca-texto, o pincel mais grosso
    for (const [x, y] of points) { x0 = Math.min(x0, x - pad); y0 = Math.min(y0, y - pad); x1 = Math.max(x1, x + pad); y1 = Math.max(y1, y + pad); }
  }
  const bw = Math.ceil(x1 - x0), bh = Math.ceil(y1 - y0);
  const paths = inks.map((i) => ({ ...i, points: i.points.map(([x, y, p = 0.5]) => [+(x - x0).toFixed(1), +(y - y0).toFixed(1), +p.toFixed(2)]) }));
  return { ...base(bw), type: "stroke", placed: true, x: Math.round(x0), y: Math.round(y0), bw, bh, paths };
}

export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** Uma linha que identifica o item em listas e avisos. */
export function titleOf(o: Item): string {
  const first = (s: string) => s.split("\n").map((l) => l.replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+(\[.\]\s*)?/, "").replace(/[*_`~]/g, "").trim()).find(Boolean) ?? "";
  switch (o.type) {
    case "video": return o.title || `youtu.be/${o.yt}`;
    case "page": return o.title || o.url.replace(/^https?:\/\/(www\.)?/, "");
    case "note": return first(o.text) || "Nota";
    case "text": return first(o.md) || "Texto";
    case "image": return first(o.why) || (o.animated ? "GIF" : "Imagem");
    case "stroke": return "Desenho";
    default: return "Item";
  }
}
export const KIND: Record<Item["type"], string> = { video: "Vídeo", page: "Página", note: "Nota", text: "Texto", image: "Imagem", stroke: "Desenho" };
export const kindOf = (o: Item) => (o.type === "image" && o.animated ? "GIF" : KIND[o.type] ?? "Item");
/** Tudo que dá para procurar num item. */
export function wordsOf(o: Item): string {
  switch (o.type) {
    case "video": return [o.title, o.channel, o.why, ...o.moments.map((m) => m.label)].join(" ");
    case "page": return [o.title, o.desc, o.site, o.why, o.url].join(" ");
    case "note": return o.text;
    case "text": return o.md;
    case "image": return o.why;
    default: return "";
  }
}

const lines = (text: string, char: number, w: number) => text.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil((l.length * char) / Math.max(40, w))), 0);

/** Altura de um desenho numa largura: a escolhida, ou a da proporção original. */
export const strokeHeight = (o: Stroke, w = o.w) => (o.h ? (o.h * w) / (o.w || 1) : (w * o.bh) / (o.bw || 1));
/** Altura estimada, usada enquanto o item não foi medido na tela. */
export function heightOf(o: Item, w = o.w): number {
  if (o.type === "stroke") return Math.round(strokeHeight(o, w));
  if (o.h) { const { h, ...free } = o; return o.type === "note" || o.type === "text" ? Math.max(h!, heightOf(free as Item, w)) : h!; }
  const inner = w - 16;
  const why = (t: string) => (t ? lines(t, 8, inner) * 20 + 7 : 0);
  switch (o.type) {
    case "video": return Math.round((inner * 9) / 16 + 16 + 7 + lines(titleOf(o), 7.2, inner) * 17 + 21 + why(o.why) + (o.moments.length ? 32 * Math.ceil(o.moments.length / 2) : 0));
    case "page": return Math.round((o.image ? (inner * 9) / 16 : 0) + 23 + lines(titleOf(o), 7.2, inner) * 17 + (o.desc ? Math.min(4, lines(o.desc, 6.3, inner)) * 16 + 4 : 0) + 22 + why(o.why));
    case "note": return 28 + lines(o.text, 9.4, w - 30) * 24;
    case "text": return Math.round(24 + lines(o.md, o.size * 0.52, w - 28) * o.size * 1.4);
    case "image": { const c = o.crop ?? { w: 1, h: 1 }; return Math.round((inner * o.nh * c.h) / (o.nw * c.w || 1) + 16 + why(o.why)); }
    default: return 60;
  }
}

let nameWidth = (name: string) => 58 + name.length * 12;
/** Troca a estimativa pela medida do nome na tela (ver card.ts). */
export const measureNames = (measure: (name: string) => number) => { nameWidth = measure; };
export const nameOf = (g: Group) => g.name || "Sem nome";
/** Largura do grupo minimizado: só o nome. Um nome comprido não passa da largura do grupo aberto. */
export const closedW = (g: Group) => Math.min(g.w, nameWidth(nameOf(g)));
/** A largura que aparece. `w` continua sendo a do grupo aberto, para ele voltar igual. */
export const shownW = (g: Group) => (g.folded === undefined ? g.w : closedW(g));

interface Point { x: number; y: number }
export interface Box extends Point { w: number; h: number }
/** O item pertence ao grupo onde está este ponto, perto do alto dele. */
const anchor = (o: Item): Point => ({ x: o.x + o.w / 2, y: o.y + Math.min(50, heightOf(o) / 2) });
const inside = (g: Box, p: Point) => p.x >= g.x && p.x <= g.x + g.w && p.y >= g.y && p.y <= g.y + g.h;

const area = (g: Box) => g.w * g.h;
const byId = (doc: Doc, id?: string) => (id ? doc.groups.find((g) => g.id === id) : undefined);

/** Está dentro de um grupo minimizado, direto ou não? Devolve o minimizado mais de fora, que é o que aparece. */
export function foldedOver(doc: Doc, n: Node): Group | null {
  let top: Group | null = null;
  for (let g = byId(doc, n.in), steps = 0; g && steps < 50; g = byId(doc, g.in), steps++) if (g.folded !== undefined) top = g;
  return top;
}
/** O grupo do ponto; com grupos sobrepostos vale o menor, que é o de dentro. */
export function groupAt(doc: Doc, p: Point, skip?: Set<Node>): Group | null {
  return doc.groups.filter((g) => inside({ ...g, w: shownW(g) }, p) && !skip?.has(g) && !foldedOver(doc, g)).sort((a, b) => area(a) - area(b))[0] ?? null;
}
/**
 * O grupo onde um item ou outro grupo está. Vale o lugar no quadro: um item pertence ao grupo embaixo dele, e um
 * grupo, ao que o contém por inteiro. `in` só decide quando está preenchido (vazio: em nenhum).
 */
export function groupOf(doc: Doc, n: Node): Group | null {
  if (!isGroup(n) && !n.placed) return null;
  const kept = byId(doc, n.in);
  if (kept) return kept;
  if (n.in === "") return null;
  if (!isGroup(n)) return groupAt(doc, anchor(n));
  return doc.groups.filter((g) => g !== n && g.folded === undefined && area(g) > area(n) && n.x >= g.x && n.y >= g.y && n.x + n.w <= g.x + g.w && n.y + n.h <= g.y + g.h && !foldedOver(doc, g))
    .sort((a, b) => area(a) - area(b))[0] ?? null;
}
/** Itens de cada grupo, numa passada só. */
export function byGroup(doc: Doc): Map<string, Item[]> {
  const out = new Map<string, Item[]>(doc.groups.map((g) => [g.id, []]));
  for (const o of doc.items) { const g = groupOf(doc, o); if (g) out.get(g.id)!.push(o); }
  return out;
}
export const membersOf = (doc: Doc, g: Group) => doc.items.filter((o) => groupOf(doc, o)?.id === g.id);
/** Os grupos de dentro de cada grupo. Os que não estão em nenhum ficam na chave vazia. */
export function groupTree(doc: Doc): Map<string, Group[]> {
  const out = new Map<string, Group[]>([["", []], ...doc.groups.map((g): [string, Group[]] => [g.id, []])]);
  for (const g of doc.groups) out.get(groupOf(doc, g)?.id ?? "")!.push(g);
  return out;
}
/** "Curso › Aula 1": o nome com os grupos em volta. */
export function pathOf(doc: Doc, g: Group): string {
  const up = groupOf(doc, g);
  return `${up ? `${pathOf(doc, up)} › ` : ""}${g.name || "Sem nome"}`;
}
/** Tudo que está num grupo, em qualquer profundidade. */
export function contentsOf(doc: Doc, g: Group): Node[] {
  const items = byGroup(doc), tree = groupTree(doc);
  const all = (id: string): Node[] => [...items.get(id)!, ...tree.get(id)!.flatMap((k) => [k, ...all(k.id)])];
  return all(g.id);
}
/**
 * Leva para a lixeira. Um grupo vai com tudo que está nele, em qualquer profundidade. Devolve o que saiu do quadro.
 * As posições ficam como estavam, e `in` guarda quem estava em qual grupo.
 */
export function removeAll(doc: Doc, ids: string[]): Node[] {
  const picked = [...doc.groups, ...doc.items].filter((n) => ids.includes(n.id));
  const kids = new Map(picked.map((n) => [n, isGroup(n) ? contentsOf(doc, n) : []]));
  const inner = new Set([...kids.values()].flat());
  const roots = picked.filter((n) => !inner.has(n)), at = new Date().toISOString();
  const homes = new Map(roots.flatMap((n) => [n, ...kids.get(n)!]).map((n) => [n, groupOf(doc, n)]));
  const entries = roots.map((root): Trashed => {
    const all = [root, ...kids.get(root)!], home = homes.get(root);
    for (const n of all.slice(1)) if (isGroup(n) || n.type !== "stroke") n.in = homes.get(n)!.id;
    delete root.in;
    return { id: newId(), at, root: root.id, ...(home && { home: { id: home.id, x: home.x, y: home.y } }), groups: all.filter(isGroup), items: all.filter((n): n is Item => !isGroup(n)) };
  });
  doc.groups = doc.groups.filter((g) => !homes.has(g));
  doc.items = doc.items.filter((o) => !homes.has(o));
  if (entries.length) doc.trash = [...entries, ...(doc.trash ?? [])];
  return [...homes.keys()];
}
/** O que foi apagado de uma vez: o grupo ou o item, sem o que estava dentro. */
export const rootOf = (t: Trashed): Node | undefined => [...t.groups, ...t.items].find((n) => n.id === t.root);

/** Traz de volta: para o grupo de onde saiu, se ele ainda existir, ou para perto de onde estava. */
export function restore(doc: Doc, id: string, height: HeightOf = heightOf): Node | null {
  const t = doc.trash?.find((o) => o.id === id), root = t && rootOf(t);
  if (!t || !root) return null;
  doc.trash = doc.trash!.filter((o) => o !== t);
  const move = (dx: number, dy: number) => { for (const n of [...t.groups, ...t.items]) { n.x += dx; n.y += dy; } };
  const home = t.home && doc.groups.find((g) => g.id === t.home!.id);
  if (!isGroup(root) && root.type === "stroke") {
    if (home) { move(home.x - t.home!.x, home.y - t.home!.y); if (home.folded !== undefined) root.in = home.id; }
  } else if (home) {
    // Bem abaixo de tudo, para um desenho que veio junto não grudar em outro cartão. As colunas acertam o lugar.
    move(home.x + 17 - root.x, home.y + 1e5 - root.y);
    Object.assign(root, { in: home.id, flow: true });
    delete root.own; // o lugar dele pode já ser de outro
  } else if (isGroup(root) || root.placed) {
    const h = isGroup(root) ? root.h : height(root, root.w);
    if (!isFree(doc, { x: root.x, y: root.y, w: root.w, h }, height)) { const p = freeSpot(doc, root.w, h, root, height); move(p.x - root.x, p.y - root.y); }
  }
  doc.groups.push(...t.groups);
  doc.items.push(...t.items);
  return root;
}
/** Anota em cada um o grupo onde está agora, para mexer nas posições sem ninguém trocar de grupo. */
export function hold(doc: Doc) {
  const now = [...doc.groups, ...doc.items].map((n) => [n, groupOf(doc, n)?.id] as const);
  for (const [n, id] of now) {
    // Um desenho num grupo à vista acompanha o que está embaixo dele, não o grupo.
    if (id && !isGroup(n) && n.type === "stroke" && !n.in) continue;
    n.in = id ?? "";
  }
}
/** Minimiza ou abre. Quem arruma o quadro depois (tidy.ts) cuida das posições. */
export function toggleFold(doc: Doc, g: Group) {
  const inner = contentsOf(doc, g), strokes = inner.filter((n) => !isGroup(n) && n.type === "stroke").map((n) => [n, groupOf(doc, n)!.id] as const);
  hold(doc);
  if (g.folded === undefined) {
    for (const [n, id] of strokes) n.in = id;
    g.folded = g.h;
    g.h = GROUP_HEAD;
    const by = keepCorner(g, g.folded);
    for (const n of [g, ...inner]) { n.x += by.x; n.y += by.y; }
  } else {
    g.back = g.folded;
    delete g.folded;
    // À vista de novo, um desenho volta a acompanhar o que está embaixo dele.
    for (const [n] of strokes) if (!foldedOver(doc, n)) delete n.in;
  }
}

export const count = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;

/** A caixa reta em volta de uma caixa girada. */
export function boxOver(b: Box, deg = 0): Box {
  if (!deg) return { x: b.x, y: b.y, w: b.w, h: b.h };
  const a = (deg * Math.PI) / 180, cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a)), w = b.w * cos + b.h * sin, h = b.w * sin + b.h * cos;
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
}
/**
 * O espaço que algo pede no quadro. Girado, cobre também ele reto, porque é pelo lugar que um cartão pertence a um
 * grupo: assim nada solto fica dentro de um grupo por engano, e nada que está nele escapa.
 */
export function footOf(n: Node, h: number): Box {
  const own = { x: n.x, y: n.y, w: n.w, h };
  if (!n.rot) return own;
  const b = boxOver(own, n.rot);
  const w = Math.max(b.w, n.w), tall = Math.max(b.h, h);
  return { x: n.x + (n.w - w) / 2, y: n.y + (h - tall) / 2, w, h: tall };
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
type HeightOf = (o: Item, w: number) => number;
function boxes(doc: Doc, height: HeightOf): Box[] {
  return [...doc.items.filter((o) => o.placed && !o.in && o.type !== "stroke").map((o) => footOf(o, height(o, o.w))), ...doc.groups.filter((g) => !g.in).map((g) => footOf(g, g.h))];
}
export const isFree = (doc: Doc, box: Box, height: HeightOf = heightOf) => !boxes(doc, height).some((t) => overlaps(box, t));

/** Primeiro espaço livre a partir de um ponto, andando em linhas. */
export function freeSpot(doc: Doc, w: number, h: number, from: Point, height: HeightOf = heightOf): Point {
  const taken = boxes(doc, height);
  for (let row = 0; row < 200; row++) {
    for (let col = 0; col < 5; col++) {
      const box = { x: from.x + col * (CARD_W + 20), y: from.y + row * 60, w, h };
      if (!taken.some((t) => overlaps(box, t))) return { x: box.x, y: box.y };
    }
  }
  return from;
}

/** Põe um item ou grupo no fim de um grupo. O lugar exato sai das colunas (tidy.ts), que se refazem a cada mudança. */
export function placeInGroup(doc: Doc, n: Node, g: Group) {
  const others = [...doc.items, ...doc.groups].filter((o) => o !== n && groupOf(doc, o) === g);
  Object.assign(n, { in: g.id, flow: true, x: g.x + 17, y: Math.max(g.y + GROUP_HEAD, ...others.map((o) => o.y)) + 1 });
  delete n.own;
  if (!isGroup(n)) n.placed = true;
}

/** Minimizado, o grupo cresce com o nome: um cartão solto ao lado não passa a ser dele por isso. */
export function renameGroup(doc: Doc, g: Group, name: string) {
  const loose = doc.items.filter((o) => o.placed && !groupOf(doc, o));
  g.name = name;
  for (const o of loose) if (groupOf(doc, o) === g) o.in = "";
}

/** Dia local, como "2026-12-22". */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(+d) ? "" : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function dayLabel(day: string, now = new Date()): string {
  if (!day) return "Sem data";
  const [y, m, d] = day.split("-").map(Number);
  const text = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { day: "numeric", month: "long", ...(y !== now.getFullYear() && { year: "numeric" }) });
  if (day === dayOf(now.toISOString())) return `Hoje, ${text}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return day === dayOf(yesterday.toISOString()) ? `Ontem, ${text}` : text;
}
export const newest = <T extends Item>(list: T[]): T[] => [...list].sort((a, b) => (Date.parse(b.addedAt) || 0) - (Date.parse(a.addedAt) || 0));

/** CSV do Google Takeout: o ID do vídeo na primeira coluna e a data em que foi salvo na segunda. */
export function readTakeout(csv: string): { yt: string; addedAt?: string }[] {
  const out = new Map<string, { yt: string; addedAt?: string }>();
  for (const line of csv.split(/\r?\n/)) {
    const [id, date] = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (!/^[\w-]{11}$/.test(id ?? "") || out.has(id)) continue;
    const ms = Date.parse((date ?? "").replace(/ UTC$/, "Z").replace(/^(\d{4}-\d\d-\d\d) /, "$1T"));
    if (date && Number.isNaN(ms)) continue; // linha de cabeçalho ou texto solto
    out.set(id, { yt: id, ...(date && { addedAt: new Date(ms).toISOString() }) });
  }
  return [...out.values()];
}

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function matches(query: string, text: string): boolean {
  const t = fold(text);
  return fold(query).split(/\s+/).every((w) => t.includes(w));
}
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const p = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}
