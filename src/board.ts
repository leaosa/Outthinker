/** Quadro livre: arrastar, girar, zoom, ímã, grupos, notas e desenho. */
import { card, signature, sizeCard } from "./card";
import { button, el, iconButton } from "./dom";
import { still } from "./fly";
import { icon } from "./icons";
import { inkNode, inkPath, svg } from "./ink";
import { byGroup, CARD_W, contentsOf, count, foldedOver, footOf, freeSpot, groupColor, GROUP_COLORS, GROUP_HEAD, GROUP_W, groupOf, groupTree, hold, isFree, isGroup, matches, nameOf, newId, newStroke, nextColor, NOTE_COLORS, placeInGroup, renameGroup, shownW, titleOf, wordsOf, type Box, type Doc, type Group, type Ink, type Item, type Node as Thing, type Picture } from "./model";
import { around, cover, groupUnder, isTurned, pose, turn, within, trim, type Pose } from "./pose";
import { hasText } from "./receive";
import { setting, settings } from "./settings";
import { byReading, landing, spot, tidyInside, units } from "./tidy";
import { resharpen } from "./sharp";
import { bindText, itemById, type Point, type Selected, type Ui } from "./ui";

const MIN_SCALE = 0.1;
/** Abaixo disto não dá mais para ler os cartões: os nomes dos grupos viram etiquetas de tamanho fixo na tela. */
const FAR = 0.5;
const MAX_SCALE = 4;
/** Painel (300) mais a margem dele; ver .panel em styles.css. */
const PANEL_W = 312;
const ARROWS: Record<string, [number, number]> = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
/** O menor tamanho de um grupo: o nome e um pouco de fundo. */
const SMALL = { w: 120, h: 64 };
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

interface Gesture { move(p: Point, e: PointerEvent): void; end(moved: boolean): void }
interface Shown { node: HTMLElement; sign: string }

export class Board {
  readonly root = el("div", "board");
  private world = el("div", "world");
  private frame = el("div", "frame");
  private chosen: HTMLElement | null = null;
  /** O selecionado mudou de tamanho (texto digitado, letra que chegou): a barra acompanha. */
  private sizes = new ResizeObserver(() => this.placeBar());
  private guides = el("div", "guides");
  private bar = el("div", "actions-bar glass");
  private shown = new Map<string, Shown>();
  private pointers = new Map<number, Point>();
  private gesture: Gesture | null = null;
  private start: Point = { x: 0, y: 0 };
  private moved = false;
  private pinch: { dist: number; mid: Point } | null = null;
  private space = false;
  /** Grupo recém-criado, que pede o nome uma vez. */
  private naming = "";
  private lastTap = { id: "", at: 0 };
  /** No primeiro desenho de um quadro nada aparece com animação. */
  private fresh = "";
  onView: () => void = () => {};

  constructor(private ui: Ui) {
    for (const h of ["n", "s", "e", "w", "nw", "ne", "sw", "se", "turn"]) {
      const k = el("span", `knob ${h}`);
      k.dataset.knob = h;
      k.title = h === "turn" ? "Girar" : `${h.length > 1 ? "Mudar o tamanho (Shift mantém a proporção; numa imagem, deixa esticar)" : h === "n" || h === "s" ? "Mudar a altura" : "Mudar a largura"}. Duplo clique: tamanho do conteúdo`;
      this.frame.append(k);
    }
    this.bar.setAttribute("role", "toolbar");
    this.bar.setAttribute("aria-label", "Ações do item");
    this.root.append(this.world, this.bar);
    this.root.addEventListener("pointerdown", (e) => this.down(e));
    this.root.addEventListener("pointermove", (e) => { this.move(e); if (!this.pointers.size) this.feel(e); });
    this.root.addEventListener("pointerleave", () => { if (!this.pointers.size) this.feel(null); });
    for (const t of ["pointerup", "pointercancel"] as const) this.root.addEventListener(t, (e) => this.up(e));
    this.root.addEventListener("contextmenu", (e) => {
      if ((e.target as Element).closest("textarea, input")) return;
      e.preventDefault();
      this.cancel();
      if (ui.tool === "draw") return;
      const node = (e.target as Element).closest<HTMLElement>("[data-kind=item]");
      const item = itemById(ui, node?.dataset.id) ?? null;
      if (item && !ui.picked.has(item.id)) ui.select("item", item.id);
      ui.menu({ x: e.clientX, y: e.clientY }, item);
    });
    // O clique que termina um arrasto não abre o vídeo.
    this.root.addEventListener("click", (e) => {
      if (this.moved) { e.stopPropagation(); e.preventDefault(); this.moved = false; return; }
      const link = (e.target as Element).closest<HTMLElement>("[data-href]");
      if (!(e.ctrlKey || e.metaKey)) return;
      if (link) { e.stopPropagation(); ui.open(link.dataset.href!); }
      // Com Ctrl o clique seleciona: não toca o vídeo nem marca a tarefa.
      else if ((e.target as Element).closest(".world [data-id]") && ui.tool === "select") { e.stopPropagation(); e.preventDefault(); }
    }, true);
    this.root.addEventListener("wheel", (e) => {
      if ((e.target as Element).closest("textarea, .editor")) return;
      e.preventDefault();
      if (e.shiftKey) return this.pan(-(e.deltaY || e.deltaX), 0);
      this.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.03 : 0.0015)), this.local(e));
    }, { passive: false });
    window.addEventListener("keydown", (e) => {
      if (e.code !== "Space" || (e.target as Element).closest?.("input, textarea, button, select")) return;
      e.preventDefault();
      this.space = true;
      this.root.classList.add("panning");
    });
    const release = () => { this.space = false; this.root.classList.remove("panning"); };
    window.addEventListener("keyup", (e) => { this.arrows.delete(e.key.toLowerCase()); if (e.code === "Space") release(); });
    window.addEventListener("blur", () => { this.arrows.clear(); release(); });
  }

  private local(e: { clientX: number; clientY: number }): Point {
    const r = this.root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private toWorld(p: Point): Point {
    const { view } = this.ui.store.doc;
    return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
  }
  worldAt = (e: { clientX: number; clientY: number }) => this.toWorld(this.local(e));
  /** Onde um ponto do quadro está na tela, relativo à área do quadro. */
  toScreen(p: Point): Point {
    const { view } = this.ui.store.doc;
    return { x: p.x * view.scale + view.x, y: p.y * view.scale + view.y };
  }

  /** Largura do quadro que o painel flutuante não cobre. */
  get room() { return this.root.clientWidth - ((settings.panel || this.ui.trash) && !this.ui.compact ? PANEL_W : 0); }

  /** Um espaço livre dentro da parte visível; sem nenhum, o primeiro livre a partir dela. */
  visibleSpot(w: number, h: number): Point {
    const { doc } = this.ui.store;
    const a = this.toWorld({ x: 76, y: 88 }), b = this.toWorld({ x: this.room - 16, y: this.root.clientHeight - 80 });
    for (let y = a.y; y + h <= b.y; y += 24) for (let x = a.x; x + w <= b.x; x += 24) if (isFree(doc, { x, y, w, h }, this.ui.height)) return { x: Math.round(x), y: Math.round(y) };
    const s = freeSpot(doc, w, h, a, this.ui.height);
    return { x: Math.round(s.x), y: Math.round(s.y) };
  }

  // ---- vista ----

  private applyView(smooth = false) {
    const { x, y, scale } = this.ui.store.doc.view;
    this.world.classList.toggle("gliding", smooth && !still());
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    this.world.style.setProperty("--k", String(1 / scale));
    this.root.classList.toggle("far", scale < FAR);
    this.drawGrid();
    if (smooth && !still()) {
      this.bar.classList.add("away");
      setTimeout(() => { this.world.classList.remove("gliding"); this.bar.classList.remove("away"); this.placeBar(); }, 260);
    } else this.placeBar();
    resharpen(scale);
    this.onView();
  }

  drawGrid() {
    const { view } = this.ui.store.doc, { grid, gridSize } = settings;
    let step = gridSize * view.scale;
    while (step < 9) step *= 2; // muito afastado: um ponto a cada dois, para não virar borrão
    const s = this.root.style;
    s.backgroundImage = grid === "none" ? "none"
      : grid === "dots" ? "radial-gradient(#d0d0d6 1px, transparent 1.2px)"
      : "linear-gradient(to right, rgb(0 0 0 / 6%) 1px, transparent 1px), linear-gradient(to bottom, rgb(0 0 0 / 6%) 1px, transparent 1px)";
    s.backgroundSize = `${step}px ${step}px`;
    s.backgroundPosition = `${view.x}px ${view.y}px`;
  }

  private pan(dx: number, dy: number) {
    this.ui.store.live(({ view }) => { view.x += dx; view.y += dy; });
    this.applyView();
  }
  /** Setas apertadas e o que falta andar. Um toque anda um passo; segurar desliza sem parar. */
  private arrows = new Set<string>();
  private ahead: Point = { x: 0, y: 0 };
  private gliding = false;
  /** Uma seta do teclado: a vista anda para o lado dela. */
  arrow(key: string, fast = false) {
    const to = ARROWS[key];
    if (!to || this.arrows.has(key)) return;
    this.arrows.add(key);
    this.ahead.x -= to[0] * 80;
    this.ahead.y -= to[1] * 80;
    if (this.gliding) return;
    this.gliding = true;
    const begun = performance.now();
    let last = begun;
    const step = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - last)) / 1000;
      last = now;
      if (now - begun > 180) for (const k of this.arrows) { const [x, y] = ARROWS[k], v = (fast ? 2400 : 1000) * dt; this.ahead.x -= x * v; this.ahead.y -= y * v; }
      const part = still() ? 1 : 1 - Math.exp(-dt * 14), dx = this.ahead.x * part, dy = this.ahead.y * part;
      this.ahead.x -= dx;
      this.ahead.y -= dy;
      const done = !this.arrows.size && Math.hypot(this.ahead.x, this.ahead.y) < 0.5;
      this.pan(done ? dx + this.ahead.x : dx, done ? dy + this.ahead.y : dy);
      if (!done) return requestAnimationFrame(step);
      this.ahead = { x: 0, y: 0 };
      this.gliding = false;
    };
    requestAnimationFrame(step);
  }
  zoomBy(factor: number, at?: Point) {
    const c = at ?? { x: this.room / 2, y: this.root.clientHeight / 2 };
    this.ui.store.live(({ view }) => {
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
      view.x = c.x - ((c.x - view.x) / view.scale) * scale;
      view.y = c.y - ((c.y - view.y) / view.scale) * scale;
      view.scale = scale;
    });
    this.applyView(!at);
  }
  resetZoom = () => this.zoomBy(1 / this.ui.store.doc.view.scale);

  private boxOf(o: Item): Box {
    // Sem quebra de linha, a largura é a do texto na tela.
    const node = o.type === "text" && !o.wrap ? this.shown.get(o.id)?.node : null;
    return { x: o.x, y: o.y, w: node?.offsetWidth || o.w, h: this.ui.height(o, o.w) };
  }

  private flat(n: Thing): Box & { rot?: number } { return { ...(isGroup(n) ? { x: n.x, y: n.y, w: n.w, h: n.h } : this.boxOf(n)), rot: n.rot }; }
  /** Onde algo aparece, com o giro dele e dos grupos em volta. */
  poseOf(n: Thing, doc = this.ui.store.doc, chain?: Thing[]): Pose { const p = this.whole(n, doc, chain); return isGroup(n) ? trim(p, shownW(n)) : p; }
  /** O mesmo, mas um grupo minimizado conta com a largura que tem aberto. */
  private whole(n: Thing, doc = this.ui.store.doc, chain?: Thing[]): Pose { return pose(this.flat(n), (chain as Group[]) ?? (isTurned(doc) ? around(doc, n) : [])); }
  /** Um ponto da tela nas contas de quem está ali: dentro de um grupo girado, elas são as dele reto. */
  modelAt(p: Point): Point { const { doc } = this.ui.store; return within(doc, groupUnder(doc, p), p); }
  private seat(node: HTMLElement | undefined, p: Pose) {
    if (node) Object.assign(node.style, { left: `${p.x}px`, top: `${p.y}px`, rotate: p.rot ? `${p.rot}deg` : "" });
  }
  /** Mostra o quadro inteiro. */
  fit = () => {
    const { doc } = this.ui.store;
    const all: Box[] = [...doc.groups, ...doc.items.filter((o) => o.placed)].filter((n) => !n.in).map((n) => cover(this.poseOf(n)));
    if (!all.length) return;
    const x = Math.min(...all.map((b) => b.x)), y = Math.min(...all.map((b) => b.y));
    const w = Math.max(...all.map((b) => b.x + b.w)) - x, h = Math.max(...all.map((b) => b.y + b.h)) - y;
    const left = this.ui.compact ? 16 : 72, top = 86;
    const scale = Math.min(1, Math.max(MIN_SCALE, Math.min((this.room - left - 24) / w, (this.root.clientHeight - top - (this.ui.compact ? 90 : 64)) / h)));
    this.ui.store.live((d) => (d.view = { x: left - x * scale, y: top - y * scale, scale }));
    this.applyView(true);
  };

  /** Leva a vista até um item que está fora dela. */
  reveal(o: Thing) {
    const b = cover(this.poseOf(foldedOver(this.ui.store.doc, o) ?? o)), a = this.toScreen(b), z = this.toScreen({ x: b.x + b.w, y: b.y + b.h });
    if (z.x > 80 && z.y > 90 && a.x < this.room - 40 && a.y < this.root.clientHeight - 40) return;
    this.ui.store.live(({ view }) => { view.x += this.room / 2 - (a.x + z.x) / 2; view.y += this.root.clientHeight / 2 - (a.y + z.y) / 2; });
    this.applyView(true);
  }

  // ---- desenho da tela: só muda o que mudou ----

  render() {
    const { ui } = this, { doc, id: board } = ui.store;
    const first = this.fresh !== board;
    if (first) { this.shown.forEach((s) => s.node.remove()); this.shown.clear(); this.fresh = board; }
    this.applyView();
    this.root.dataset.tool = ui.tool;
    this.root.classList.toggle("auto", !!doc.auto);
    // Uma seleção nova, ou algo apagado de outro jeito, desfaz a seleção de vários.
    if (ui.selected) ui.picked.clear();
    for (const id of ui.picked) if (!doc.groups.some((g) => g.id === id && !g.in) && !doc.items.some((o) => o.id === id && o.placed && !o.in)) ui.picked.delete(id);
    if (ui.picked.size === 1) ui.picked.clear();

    const members = byGroup(doc), order: HTMLElement[] = [], used = new Set<string>();
    const put = (id: string, sign: string, make: () => HTMLElement, place: (n: HTMLElement) => void) => {
      const old = this.shown.get(id);
      const was = old && { x: parseFloat(old.node.style.left), y: parseFloat(old.node.style.top), w: old.node.style.width, h: old.node.style.height };
      const node = old?.sign === sign ? old.node : make();
      if (old && old.node !== node) old.node.replaceWith(node);
      place(node);
      this.shown.set(id, { node, sign });
      used.add(id);
      order.push(node);
      if (first || still()) return;
      const now = { x: parseFloat(node.style.left), y: parseFloat(node.style.top) };
      if (!old) node.animate([{ opacity: 0, scale: "0.94" }, { opacity: 1, scale: "1" }], { duration: 240, easing: EASE });
      else if (was && (was.x !== now.x || was.y !== now.y)) node.animate([{ translate: `${was.x - now.x}px ${was.y - now.y}px` }, { translate: "0 0" }], { duration: 340, easing: EASE });
      if (was?.h && was.h !== node.style.height) node.animate([{ width: was.w, height: was.h }, { width: node.style.width, height: node.style.height }], { duration: 340, easing: EASE });
    };

    // Os de dentro por cima dos de fora. O que está num grupo minimizado tem `in` e não aparece.
    const tree = groupTree(doc), nested = (g: Group): Group[] => [g, ...tree.get(g.id)!.flatMap(nested)];
    const total = (g: Group): Item[] => [...members.get(g.id)!, ...tree.get(g.id)!.flatMap(total)];
    for (const g of tree.get("")!.flatMap(nested)) {
      if (g.in) continue;
      const all = total(g), found = ui.query && g.folded !== undefined ? all.filter((o) => matches(ui.query, wordsOf(o))).length : 0;
      const hinted = [...ui.hints].filter(([, to]) => to.id === g.id).map(([i]) => itemById(ui, i)!).filter(Boolean);
      const slot = hinted.length && g.folded === undefined ? this.slotOf(g, [...members.get(g.id)!.filter((o) => o.type !== "stroke").map((o) => this.boxOf(o)), ...tree.get(g.id)!]) : null;
      put(g.id, JSON.stringify([g.name, g.color, all.length, found, g.folded !== undefined, hinted.map(titleOf), slot]), () => this.group(g, found ? `${found} de ${count(all.length)}` : count(all.length), found > 0, hinted, slot), (node) => {
        this.seat(node, this.poseOf(g));
        Object.assign(node.style, { width: `${shownW(g)}px`, height: `${g.h}px` });
        node.style.setProperty("--open", `${g.w}px`);
        node.classList.toggle("inner", !tree.get("")!.includes(g));
        node.classList.toggle("picked", ui.picked.has(g.id));
      });
    }
    for (const o of doc.items) {
      if (!o.placed || o.in) continue;
      put(o.id, signature(ui, o), () => this.wrap("item", o.id, "item", card(ui, o)), (node) => {
        const w = o.type === "text" && !o.wrap ? "max-content" : `${o.w}px`;
        node.style.width = w;
        sizeCard(node.firstElementChild as HTMLElement, o);
        this.seat(node, this.poseOf(o));
        node.classList.toggle("picked", ui.picked.has(o.id));
        node.classList.toggle("dim", !!ui.query && !matches(ui.query, wordsOf(o)));
      });
    }
    for (const [id, s] of this.shown) if (!used.has(id)) { s.node.remove(); this.shown.delete(id); }
    order.push(this.guides);
    order.forEach((node, i) => { if (this.world.children[i] !== node) this.world.insertBefore(node, this.world.children[i] ?? null); });
    while (this.world.children.length > order.length) this.world.lastChild!.remove();

    if (!used.size && !ui.query) this.world.append(el("div", "empty", el("h2", "", "Seu quadro está vazio"), el("p", "", "Cole um link, um texto ou uma imagem com Ctrl+V. Dois cliques criam uma nota.")));
    this.renderBar();
    if (ui.editing) this.world.querySelector<HTMLTextAreaElement>(".note textarea")?.focus({ preventScroll: true });
  }

  private wrap(kind: Selected["kind"], id: string, cls: string, ...children: Node[]) {
    const node = el("div", cls, ...children);
    node.dataset.kind = kind;
    node.dataset.id = id;
    return node;
  }

  /** Lugar livre no grupo para a sugestão, relativo a ele. Nulo quando está cheio. */
  private slotOf(g: Group, taken: Box[]): Box | null {
    const cols = Math.max(1, Math.round((g.w + 20) / (CARD_W + 20))), w = Math.floor((g.w - 34 - 14 * (cols - 1)) / cols);
    for (let y = GROUP_HEAD; y + 120 <= g.h - 17; y += 10) for (let c = 0; c < cols; c++) {
      const x = 17 + c * (w + 14), hits = (h: number) => taken.some((t) => t.x < g.x + x + w && t.x + t.w > g.x + x && t.y < g.y + y + h + 8 && t.y + t.h + 8 > g.y + y);
      let h = Math.min(188, g.h - 17 - y);
      while (h >= 120 && hits(h)) h -= 10;
      if (h >= 120) return { x, y, w, h };
    }
    return null;
  }

  private group(g: Group, info: string, found: boolean, hinted: Item[], slot: Box | null) {
    const [bg, fg] = groupColor(g), first = hinted[0];
    const tip = g.folded === undefined ? "Minimizar" : "Abrir", fold = button("", () => this.ui.fold(g.id), "fold");
    fold.append(icon("down"));
    fold.title = tip;
    fold.setAttribute("aria-label", `${tip} ${g.name || "grupo"}`);
    fold.setAttribute("aria-expanded", String(g.folded === undefined));
    const head = el("header", "", fold, el("h3", "", nameOf(g)));
    // Minimizado, o grupo tem o tamanho do nome: a contagem fica na dica, e só o que pede atenção aparece ao lado.
    const side = g.folded === undefined ? head : el("div", "beside");
    if (side === head || found) side.append(el("small", "", info));
    if (side !== head) { head.title = `${nameOf(g)}: ${info}`; head.append(side); }
    const node = this.wrap("group", g.id, "group" + (g.folded === undefined ? "" : " folded"), head);
    Object.assign(node.style, { background: bg, color: fg });
    node.style.setProperty("--ink", fg);
    if (!first) return node;
    const accept = () => this.ui.place(itemById(this.ui, first.id)!, g.id);
    if (slot) {
      const box = el("div", "slot", el("p", "", icon("spark"), el("span", "", `“${titleOf(first)}” parece ser daqui`)), button("Pôr aqui", accept));
      Object.assign(box.style, { left: `${slot.x}px`, top: `${slot.y}px`, width: `${slot.w}px`, height: `${slot.h}px` });
      node.append(box);
    } else {
      const b = button("", accept, "hint");
      b.title = `“${titleOf(first)}” parece ser daqui`;
      b.append(icon("spark"), "Pôr aqui");
      if (side === head) head.insertBefore(b, head.lastChild);
      else side.prepend(b);
    }
    return node;
  }

  // ---- seleção ----

  /** Barra flutuante e moldura do que está selecionado. */
  private renderBar() {
    const { ui } = this, { doc } = ui.store, s = ui.selected;
    this.bar.replaceChildren();
    const g = s?.kind === "group" ? doc.groups.find((o) => o.id === s.id) : undefined;
    const o = s?.kind === "item" ? itemById(ui, s.id) : undefined;
    const swatches = (colors: [string, string][], current: string, set: (name: string) => void) =>
      el("div", "swatches", ...colors.map(([name, css]) => {
        const b = button("", () => set(name), "swatch" + (name === current ? " active" : ""));
        b.style.background = css;
        b.title = name[0].toUpperCase() + name.slice(1);
        b.setAttribute("aria-label", `Cor ${name}`);
        return b;
      }));
    const change = (fn: (o: Item) => void) => ui.store.change((d) => { const now = d.items.find((i) => i.id === o!.id); if (now) fn(now); });
    if (g) {
      const name = el("input");
      name.value = g.name;
      name.placeholder = "Nome do grupo";
      name.setAttribute("aria-label", "Nome do grupo");
      name.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") { e.stopPropagation(); name.blur(); } });
      bindText(ui, name, (text) => { const now = ui.store.doc.groups.find((x) => x.id === g.id); if (now) renameGroup(ui.store.doc, now, text); });
      this.bar.append(name, swatches(Object.entries(GROUP_COLORS).map(([k, v]) => [k, v[1]]), g.color, (color) => ui.store.change((d) => d.groups.forEach((x) => { if (x.id === g.id) x.color = color; }))),
        iconButton(g.folded === undefined ? "fold" : "unfold", `${g.folded === undefined ? "Minimizar" : "Abrir"} (duplo clique no nome)`, () => ui.fold(g.id)), iconButton("trash", "Apagar o grupo com tudo dentro (Delete)", () => ui.remove("group", g.id), "danger"));
      if (this.naming === g.id) requestAnimationFrame(() => { name.focus(); name.select(); });
      this.naming = "";
    } else if (o?.placed && ui.editing !== o.id) {
      const b = (...nodes: (Node | false)[]) => this.bar.append(...nodes.filter((n): n is Node => !!n));
      if (o.type === "note") b(swatches(Object.entries(NOTE_COLORS), o.color, (color) => change((n) => { if (n.type === "note") n.color = color; })), iconButton("edit", "Editar (duplo clique)", () => { ui.editing = o.id; ui.refresh(); }));
      if (o.type === "text") b(iconButton("edit", "Editar (duplo clique)", () => ui.editText(o)));
      if (!ui.compact && (o.type === "video" || o.type === "page" || o.type === "image")) b(iconButton("note", "Por que guardei isto?", () => { ui.detail = o.id; ui.trash = false; setting({ panel: true }); ui.refresh(); }));
      if (o.type === "image") {
        if (hasText(o.src)) b(iconButton("scan", "Ler o texto da imagem", () => void ui.readImage(o.id)));
        b(iconButton("crop", "Recortar", () => ui.cropImage(o.id)));
        if (o.animated) b(iconButton(o.paused || !settings.gifs ? "play" : "pause", o.paused || !settings.gifs ? "Tocar GIF" : "Pausar GIF", () => ui.toggleGif(o.id)));
      }
      b(iconButton("copy", "Copiar (Ctrl+C)", () => ui.copy(o)), iconButton("front", "Trazer para frente (Ctrl+Shift+↑)", () => ui.stack(o, true)),
        iconButton("behind", "Enviar para trás (Ctrl+Shift+↓)", () => ui.stack(o, false)), iconButton("trash", "Apagar (Delete)", () => ui.remove("item", o.id), "danger"));
    }
    if (ui.picked.size > 1) this.bar.append(el("span", "tally", `${ui.picked.size} selecionados`), iconButton("group", "Juntar num grupo (Ctrl+G)", ui.groupPicked), iconButton("trash", "Apagar (Delete)", ui.removePicked, "danger"));
    const loose = this.byHand();
    if (loose.length && this.bar.childElementCount) this.bar.insertBefore(iconButton("tidy", "Devolver à grade", () => ui.regrid(loose)), this.bar.lastChild);
    if (this.bar.childElementCount && (g || o)) this.bar.insertBefore(iconButton("turn", "Girar (R)", (e) => { const r = (e.currentTarget as Element).getBoundingClientRect(); ui.turnMenu({ x: r.left, y: r.bottom + 8 }); }), this.bar.lastChild);
    this.bar.hidden = !this.bar.childElementCount;
    this.frame.dataset.kind = g ? "group" : o?.type === "stroke" ? "stroke" : "item";
    // Nas colunas, um item começa sempre no alto e à esquerda do lugar dele: cresce para a direita e para baixo.
    const n = g ?? o;
    this.frame.classList.toggle("column", !!n && this.inColumn(n));
    this.frame.classList.toggle("folded", g?.folded !== undefined);
    this.placeBar();
  }

  /** Dos selecionados, os que foram postos à mão onde existe uma grade para voltar. */
  byHand(): string[] {
    const { ui } = this, { doc } = ui.store, ids = ui.picked.size ? ui.picked : new Set([ui.selected?.id]);
    return [...doc.groups, ...doc.items].filter((n) => n.own && ids.has(n.id) && (doc.auto || groupOf(doc, n))).map((n) => n.id);
  }

  private selectedBox(): (Box & { rot: number }) | null {
    const { selected: s, store, picked } = this.ui;
    if (picked.size > 1) {
      const all = [...store.doc.groups, ...store.doc.items].filter((n) => picked.has(n.id)).map((n) => cover(this.poseOf(n)));
      if (!all.length) return null;
      const x = Math.min(...all.map((b) => b.x)), y = Math.min(...all.map((b) => b.y));
      return { x, y, w: Math.max(...all.map((b) => b.x + b.w)) - x, h: Math.max(...all.map((b) => b.y + b.h)) - y, rot: 0 };
    }
    if (!s) return null;
    if (s.kind === "group") { const g = store.doc.groups.find((o) => o.id === s.id); return g ? this.poseOf(g) : null; }
    const o = itemById(this.ui, s.id), node = this.shown.get(s.id)?.node;
    if (!o?.placed) return null;
    return pose({ x: o.x, y: o.y, w: node?.offsetWidth || o.w, h: node?.offsetHeight || this.ui.height(o, o.w), rot: o.rot }, isTurned(store.doc) ? around(store.doc, o) : []);
  }

  /**
   * O contorno é do próprio cartão (ver .chosen no CSS) e as alças ficam dentro dele. Assim os dois têm sempre o
   * tamanho, o giro e a camada exatos do que está selecionado, também enquanto ele cresce ou desliza.
   */
  private mark() {
    const { ui } = this, s = ui.selected;
    const node = s && ui.tool !== "draw" && ui.picked.size < 2 ? this.shown.get(s.id)?.node ?? null : null;
    if (node === this.chosen && (!node || this.frame.parentElement === node)) return;
    this.chosen?.classList.remove("chosen");
    this.sizes.disconnect();
    this.chosen = node;
    this.frame.remove();
    if (!node) return;
    node.classList.add("chosen");
    node.append(this.frame);
    this.sizes.observe(node);
  }

  private placeBar() {
    const b = this.selectedBox();
    this.mark();
    if (!b) return;
    const k = this.ui.store.doc.view.scale;
    this.frame.classList.toggle("slim", b.w * k < 64);
    this.frame.classList.toggle("short", b.h * k < 64);
    this.frame.classList.toggle("mini", Math.min(b.w, b.h) * k < 44);
    if (this.bar.hidden) return;
    // Caixa na tela, já contando o giro.
    const { scale } = this.ui.store.doc.view, a = (b.rot * Math.PI) / 180;
    const h = (Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a))) * scale;
    const c = this.toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const mine = { w: this.bar.offsetWidth, h: this.bar.offsetHeight }, over = c.y - h / 2 - mine.h - (this.frame.dataset.kind === "group" && scale < FAR ? 28 : 14); // de longe, o nome do grupo passa da borda
    const low = this.root.clientHeight - mine.h - (this.ui.compact ? 74 : 64), min = 80;
    const y = over >= min ? over : Math.min(low, Math.max(min, c.y + h / 2 + 44));
    this.bar.style.left = `${Math.round(Math.max(8, Math.min(this.room - mine.w - 8, c.x - mine.w / 2)))}px`;
    this.bar.style.top = `${Math.round(y)}px`;
  }

  // ---- gestos ----

  private down(e: PointerEvent) {
    const target = e.target as Element;
    if (target.closest(".actions-bar, textarea, .editor, .slot button, .hint, .fold")) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    this.pointers.set(e.pointerId, this.local(e));
    if (this.pointers.size === 2) {
      // Segundo dedo: cancela o gesto e vira pinça.
      this.gesture?.end(false);
      this.gesture = null;
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      this.moved = true;
      return;
    }
    if (this.pointers.size > 2 || (e.button !== 0 && e.button !== 1)) return;
    this.start = this.local(e);
    this.moved = false;
    this.gesture = this.begin(e, target);
  }

  /** O menu abriu no meio do toque: o gesto não vale mais. */
  private cancel() {
    this.gesture = null;
    this.pointers.clear();
    this.pinch = null;
    this.guides.replaceChildren();
  }

  private begin(e: PointerEvent, target: Element): Gesture {
    const { ui } = this, at = this.toWorld(this.start);
    if (e.button === 1 || this.space || ui.tool === "move") return this.panning();
    if (ui.tool === "draw") return this.drawing(at, e);
    if (ui.tool === "group") return this.grouping(at);
    const knob = target.closest<HTMLElement>("[data-knob]")?.dataset.knob;
    if (knob) return knob === "turn" ? this.turning() : this.resizing(knob);
    const edge = this.edgeAt(e);
    if (edge) { // puxar a borda já muda o tamanho, sem selecionar antes
      ui.select(edge.kind, edge.id);
      this.renderBar();
      return this.resizing(edge.knob);
    }
    const node = target.closest<HTMLElement>("[data-id]"), id = node?.dataset.id ?? "";
    if (ui.tool === "text") {
      const item = itemById(ui, id);
      return item?.type === "text" ? this.dragging("item", id, () => ui.editText(item)) : { move() {}, end: (moved) => { if (!moved) ui.editText(null, this.modelAt(at)); } };
    }
    if ((e.ctrlKey || e.metaKey) && ui.tool === "select" && !target.closest("[data-href]")) return this.picking(at, node, !!target.closest("header"));
    // O fundo do grupo se comporta como quadro vazio; só o cabeçalho pega o grupo.
    if (!node || (node.dataset.kind === "group" && !target.closest("header"))) return this.panning(at);
    return this.dragging(node.dataset.kind as Selected["kind"], id);
  }

  /** Nas colunas, só as bordas da direita e de baixo mudam o tamanho: o canto de cima é o do lugar na grade. */
  private inColumn(n: Thing) { const { doc } = this.ui.store; return (isGroup(n) || n.type !== "stroke") && !n.own && (!!doc.auto || !!groupOf(doc, n)); }

  /** A borda ou o canto embaixo do ponteiro. Com o dedo vale só o canto de baixo à direita, para arrastar continuar fácil. */
  private edgeAt(e: PointerEvent): { node: HTMLElement; kind: Selected["kind"]; id: string; knob: string; rot: number } | null {
    const { ui } = this, { doc } = ui.store, touch = e.pointerType === "touch", under = e.target as Element;
    if (ui.tool !== "select" || this.space || e.ctrlKey || e.metaKey || under.closest(".actions-bar, .knob, textarea, .editor") || (touch && under.closest("button"))) return null;
    const out = touch ? 0 : 5;
    // O que está embaixo do ponteiro vale primeiro; depois, um vizinho encostado nele.
    for (const [dx, dy] of [[0, 0], ...(out ? [[out, 0], [-out, 0], [0, out], [0, -out], [8, 8], [-8, 8], [8, -8], [-8, -8]] : [])]) {
      const node = document.elementFromPoint(e.clientX + dx, e.clientY + dy)?.closest<HTMLElement>(".world [data-id]"), id = node?.dataset.id;
      const n = node && [...doc.groups, ...doc.items].find((o) => o.id === id);
      if (!node || !n || ui.editing === n.id || ui.picked.has(n.id) || (isGroup(n) ? n.folded !== undefined : n.type === "stroke")) continue;
      const r = node.getBoundingClientRect(), k = doc.view.scale, w = node.offsetWidth * k, h = node.offsetHeight * k, { rot } = this.poseOf(n), a = (-rot * Math.PI) / 180;
      const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, px = x * Math.cos(a) - y * Math.sin(a) + w / 2, py = x * Math.sin(a) + y * Math.cos(a) + h / 2;
      if (px < -out || py < -out || px > w + out || py > h + out) continue;
      if (touch) { if (Math.min(w, h) > 64 && px > w - 22 && py > h - 22) return { node, kind: isGroup(n) ? "group" : "item", id: n.id, knob: "se", rot }; continue; }
      const near = (p: number, size: number, other: boolean) => { const reach = Math.min(other ? 16 : 7, size / 5); return p <= reach ? -1 : p >= size - reach ? 1 : 0; };
      let sx = near(px, w, false), sy = near(py, h, false);
      if (sx && !sy) sy = near(py, h, true); // perto do canto, pega o canto
      else if (sy && !sx) sx = near(px, w, true);
      if (this.inColumn(n)) { sx = Math.max(0, sx); sy = Math.max(0, sy); }
      if (sx || sy) return { node, kind: isGroup(n) ? "group" : "item", id: n.id, knob: ["n", "", "s"][sy + 1] + ["w", "", "e"][sx + 1], rot };
    }
    return null;
  }
  private felt: HTMLElement | null = null;
  /** Ao passar o mouse, a borda que dá para puxar acende e o ponteiro mostra a direção. */
  private feel(e: PointerEvent | null) {
    const edge = e && e.pointerType !== "touch" ? this.edgeAt(e) : null;
    if (this.felt !== (edge?.node ?? null)) { this.felt?.classList.remove("edge"); edge?.node.classList.add("edge"); this.felt = edge?.node ?? null; }
    if (!edge) { delete this.root.dataset.edge; return; }
    const turn = Math.round((({ n: 90, s: 90, e: 0, w: 0, se: 45, nw: 45, ne: 135, sw: 135 } as Record<string, number>)[edge.knob] + edge.rot) / 45);
    this.root.dataset.edge = ["ew", "nwse", "ns", "nesw"][((turn % 4) + 4) % 4];
  }

  private panning(clears?: Point): Gesture {
    let last = this.start;
    return {
      move: (p) => { this.pan(p.x - last.x, p.y - last.y); last = p; },
      end: (moved) => {
        if (moved || !clears) return;
        if (this.twice("")) this.newNote(this.modelAt(clears));
        else this.ui.deselect();
      },
    };
  }
  /** Dois cliques no vazio: nota ali mesmo. */
  newNote: (at: Point) => void = () => {};

  private twice(id: string) {
    const now = Date.now(), yes = this.lastTap.id === id && now - this.lastTap.at < 400;
    this.lastTap = { id, at: yes ? 0 : now };
    return yes;
  }

  private dragging(kind: Selected["kind"], id: string, tap?: () => void): Gesture {
    const { ui } = this, { doc } = ui.store, before = ui.store.mark();
    const own = kind === "group" ? doc.groups.find((g) => g.id === id) : itemById(ui, id);
    if (!own) return this.panning();
    // Arrastar um dos selecionados leva todos.
    const picks: Thing[] = ui.picked.has(id) ? byReading<Thing>([...doc.groups, ...doc.items].filter((n) => ui.picked.has(n.id))) : [own];
    const withInner = new Map(picks.map((n) => [n.id, [n, ...(isGroup(n) ? contentsOf(doc, n) : [])]] as const));
    const items: Thing[] = [...new Set([own, ...picks.flatMap((n) => withInner.get(n.id)!)])], mine = new Set(items), held = new Set(items.map((o) => o.id));
    // Quem estava em qual grupo: soltar um grupo em cima de outro não pode misturar o que os dois têm.
    const homes = [...doc.groups, ...doc.items].filter((n) => isGroup(n) || (n.placed && n.type !== "stroke")).map((n) => [n, groupOf(doc, n)?.id] as const);
    const origin = items.map((o) => ({ x: o.x, y: o.y })), from = origin.map((p) => ({ ...p })), nodes = items.map((o) => this.shown.get(o.id)?.node);
    const box = kind === "group" ? { ...(own as Group), w: shownW(own as Group) } : this.boxOf(own as Item);
    const lines = this.snapLines(new Set(items.map((o) => o.id)), kind === "group");
    let over: HTMLElement | undefined;
    /** Os grupos em volta de cada um, só até o que está na mão. */
    const chains = items.map((o) => { const k = picks.find((n) => withInner.get(n.id)!.includes(o)); if (!isTurned(doc) || !k || k === o) return []; const up = around(doc, o); return up.slice(0, up.indexOf(k as Group) + 1); });
    let up = false;
    const lift = () => {
      nodes.forEach((n) => n?.classList.add("dragging"));
      if (up || !isTurned(doc)) return;
      up = true;
      // Ao sair de um grupo girado, o cartão continua onde aparece na tela.
      const by = new Map(picks.map((n) => { const b = this.whole(n); return [n, { x: b.x - n.x, y: b.y - n.y }]; }));
      items.forEach((o, i) => { const d = by.get(picks.find((n) => withInner.get(n.id)!.includes(o))!)!; from[i].x += d.x; from[i].y += d.y; });
    };
    /** O canto de algo que está na mão, nas contas do grupo onde vai cair. */
    const into = (d: Doc, g: Group | null, n: Thing): Point => {
      const b = this.flat(n), c = within(d, g, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
      return { x: c.x - b.w / 2, y: c.y - b.h / 2 };
    };
    const under = (d: Doc, n: Item) => { const b = this.flat(n); return groupUnder(d, { x: b.x + b.w / 2, y: b.y + Math.min(50, b.h / 2) }); };
    const settle = () => { nodes.forEach((n) => n?.classList.remove("dragging")); over?.classList.remove("over"); this.guides.replaceChildren(); this.world.classList.remove("sorting"); };
    const pin = (d: Doc) => {
      const all = new Map<string, Thing>([...d.groups, ...d.items].map((n) => [n.id, n]));
      for (const [n, home] of homes) if (!picks.includes(n)) { const o = all.get(n.id)!; if (home) o.in = home; else if (isGroup(o)) o.in = ""; }
    };
    // O quadro sem o que está na mão, arrumado: é nele que se decide onde o cartão entra.
    let rest: Doc | null = null, seen: Doc | null = null, target: Group | null = null, key = "";
    /** `to` é o lugar; posto à mão dentro de um grupo, é contado a partir do canto dele, que ainda pode andar. */
    let falls: { id: string; g: Group | null; to: Point; key: string; own: boolean; mates: { id: string; at: Point }[] }[] = [];
    const pins = picks.filter((n) => isGroup(n) || n.type !== "stroke");
    const lifted = () => {
      const d = structuredClone(doc);
      pin(d);
      d.items = d.items.filter((o) => !held.has(o.id));
      d.groups = d.groups.filter((g) => !held.has(g.id));
      tidyInside(d, ui.height, true);
      return d;
    };
    /** Leva o que está na mão para o lugar onde vai cair, com o grupo já escolhido. */
    const land = (d: Doc) => {
      const all = new Map<string, Thing>([...d.groups, ...d.items].map((o) => [o.id, o]));
      const put = (ids: string[], n: Thing, to: Point) => { const dx = to.x - n.x, dy = to.y - n.y; for (const k of ids) { const o = all.get(k)!; o.x += dx; o.y += dy; } };
      for (const { id, g, to, own, mates } of falls) {
        const n = all.get(id)!, home = own && g ? (all.get(g.id) as Group) : { x: 0, y: 0 };
        // Os da mesma fileira passam a ficar onde estão.
        for (const m of mates) { const o = all.get(m.id)!; put([m.id, ...(isGroup(o) ? contentsOf(d, o).map((k) => k.id) : [])], o, { x: home.x + m.at.x, y: home.y + m.at.y }); o.own = true; }
        put(withInner.get(id)!.map((o) => o.id), n, { x: home.x + to.x, y: home.y + to.y });
        n.in = g?.id ?? "";
        if (own) n.own = n.drop = true;
        else delete n.own;
      }
    };
    /** Onde cada um cai. Vários mantêm a posição entre si; os de cima, na mesma coluna, empurram os de baixo. */
    const aim = (d: Doc, magnet: boolean) => {
      const before: { g: Group; box: Box }[] = [], taken = new Map<string, Box[]>();
      let sorted = false; // o primeiro entrou na fila da grade: os outros vão junto
      falls = pins.map((n, i) => {
        const g = target ?? (isGroup(n) ? null : under(d, n));
        // No quadro livre, cada coisa fica onde for solta, até em cima de outra.
        if (g ? g.folded !== undefined : !doc.auto) return { id: n.id, g, to: n, key: "", own: !g, mates: [] };
        const at = g ? into(d, g, n) : n, all = new Map<string, Thing>([...d.groups, ...d.items].map((o) => [o.id, o])), home = g ?? { x: 0, y: 0 };
        const also = taken.get(g?.id ?? "") ?? [];
        const s = spot(doc, d, { ...n, x: at.x, y: at.y }, g, ui.height, magnet && !i, also);
        if (!g || (s.own && !sorted)) {
          taken.set(g?.id ?? "", [...also, footOf({ ...n, x: s.x, y: s.y }, this.flat(n).h)]);
          return { id: n.id, g, to: { x: s.x - home.x, y: s.y - home.y }, key: s.key, own: true, mates: s.mates.map((id) => ({ id, at: { x: all.get(id)!.x - home.x, y: all.get(id)!.y - home.y } })) };
        }
        sorted = true;
        const box = isGroup(n) ? n : this.boxOf(n);
        const above = before.filter((o) => o.g === g && o.box.x < box.x + box.w / 2 && o.box.x + o.box.w > box.x + box.w / 2).reduce((h, o) => h + o.box.h + 14, 0);
        before.push({ g, box: { x: box.x, y: box.y, w: box.w, h: box.h } });
        const { key, x, y } = ((q) => landing(doc, d, { ...n, x: q.x, y: q.y - above }, g, ui.height))(at);
        return { id: n.id, g, to: { x, y: y + i / 1000 }, key, own: false, mates: [] };
      });
    };
    /** Enquanto arrasta, os outros abrem espaço e o lugar da queda aparece tracejado. */
    const preview = (p: Point, magnet: boolean) => {
      rest ??= seen = lifted();
      const below = groupUnder(rest, p) ?? (isGroup(own) ? null : under(rest, own)), last = target && seen!.groups.find((g) => g.id === target!.id);
      // O grupo cresceu para receber o cartão: continua valendo na parte nova.
      const stay = last && last.folded === undefined && ((q) => q.x >= last.x && q.x <= last.x + last.w && q.y >= last.y && q.y <= last.y + last.h)(within(seen!, last, p)) && !(below && below.id !== last.id && contentsOf(rest, last).includes(below));
      target = stay ? rest.groups.find((g) => g.id === last.id)! : below;
      aim(rest, magnet);
      const now = falls.map((f) => f.key).join(), inside = new Set(falls.filter((f) => f.key).map((f) => f.id));
      if (now !== key || !this.world.classList.contains("sorting")) {
        key = now;
        seen = rest;
        if (inside.size) {
          seen = structuredClone(doc);
          pin(seen);
          land(seen);
          // O que não cai em grupo nenhum está na mão, não no quadro: não empurra ninguém.
          const away = new Set(picks.filter((n) => !inside.has(n.id)).flatMap((n) => withInner.get(n.id)!.map((o) => o.id)));
          seen.items = seen.items.filter((o) => !away.has(o.id));
          seen.groups = seen.groups.filter((o) => !away.has(o.id));
          tidyInside(seen, ui.height, true);
        }
        this.world.classList.add("sorting");
        this.showAt(seen, mine);
        const marks = [...seen.groups, ...seen.items].filter((o) => inside.has(o.id));
        this.guides.replaceChildren(...marks.map((o) => this.landingMark(this.poseOf(o, seen!))));
      }
      return target;
    };
    return {
      move: (p, e) => {
        lift();
        let dx = (p.x - this.start.x) / doc.view.scale, dy = (p.y - this.start.y) / doc.view.scale;
        if (settings.snap && !e.altKey && !(own as Item).rot && !doc.auto && !target) {
          const s = this.snap({ ...box, x: from[0].x + dx, y: from[0].y + dy }, lines);
          dx += s.x;
          dy += s.y;
        }
        items.forEach((o, i) => {
          o.x = Math.round(from[i].x + dx);
          o.y = Math.round(from[i].y + dy);
        });
        items.forEach((o, i) => this.seat(nodes[i], this.poseOf(o, doc, chains[i])));
        {
          const g = !isGroup(own) && !pins.length ? under(doc, own) : preview(this.toWorld(p), settings.snap && !e.altKey), node = g ? this.shown.get(g.id)?.node : undefined;
          if (node !== over) { over?.classList.remove("over"); node?.classList.add("over"); over = node; }
        }
        this.placeBar();
      },
      end: (moved) => {
        settle();
        if (moved) {
          pin(doc);
          if (up) for (const n of picks) if (!isGroup(n) && n.type === "stroke") Object.assign(n, into(doc, under(doc, n), n));
          if (rest) {
            const closed = target?.folded !== undefined && doc.groups.find((g) => g.id === target!.id);
            if (closed) for (const n of pins) placeInGroup(doc, n, closed);
            else land(doc);
          }
          for (const n of picks) if (!isGroup(n) && n.type === "stroke") n.own = true;
          // O que foi movido fica por cima.
          for (const n of picks) {
            if (isGroup(n)) doc.groups.push(...doc.groups.splice(doc.groups.indexOf(n), 1));
            else doc.items.push(...doc.items.splice(doc.items.indexOf(n), 1));
          }
          ui.store.commit(before);
          return;
        }
        if (rest) { // um segundo dedo entrou no meio: tudo volta para onde estava
          items.forEach((o, i) => Object.assign(o, origin[i]));
          return ui.refresh();
        }
        if (tap) return tap();
        if (this.twice(id)) return isGroup(own) ? ui.fold(id) : this.openItem(own);
        ui.select(kind, id);
      },
    };
  }

  /** Mostra os outros como estão em `d`, sem mudar o quadro. */
  private showAt(d: Doc, skip: Set<Thing>) {
    const mine = new Set([...skip].map((o) => o.id));
    for (const o of [...d.groups, ...d.items]) {
      const node = mine.has(o.id) ? undefined : this.shown.get(o.id)?.node;
      if (!node) continue;
      this.seat(node, this.poseOf(o, d));
      if (isGroup(o)) Object.assign(node.style, { width: `${shownW(o)}px`, height: `${o.h}px` });
    }
  }

  private landingMark(b: Pose) {
    const mark = el("div", "landing");
    Object.assign(mark.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, rotate: `${b.rot}deg` });
    return mark;
  }

  /** Duplo clique: a ação principal de cada tipo. */
  private openItem(o: Item) {
    const { ui } = this;
    if (o.type === "note") { ui.selected = { kind: "item", id: o.id }; ui.editing = o.id; ui.refresh(); }
    else if (o.type === "text") ui.editText(o);
    else if (o.type === "page") ui.open(o.url);
    else if (o.type === "video") ui.watch(o);
    else ui.select("item", o.id);
  }

  // ---- ímã ----

  private snapLines(skip: Set<string>, groups: boolean): Box[] {
    const { doc } = this.ui.store, a = this.toWorld({ x: 0, y: 0 }), b = this.toWorld({ x: this.root.clientWidth, y: this.root.clientHeight });
    const turned = isTurned(doc), straight = (n: Thing) => !n.rot && (!turned || !around(doc, n).some((g) => g.rot));
    return [...(groups ? doc.groups.filter((g) => !g.in) : []), ...doc.items.filter((o) => o.placed && !o.in && o.type !== "stroke")].filter((o) => !skip.has(o.id) && straight(o))
      .map((o) => (isGroup(o) ? { x: o.x, y: o.y, w: shownW(o), h: o.h } : this.boxOf(o))).filter((o) => o.x < b.x && o.x + o.w > a.x && o.y < b.y && o.y + o.h > a.y);
  }

  /** Quanto falta para alinhar bordas ou centros com um vizinho. Desenha as guias. */
  private snap(b: Box, others: Box[]): Point {
    const reach = 6 / this.ui.store.doc.view.scale, out = { x: 0, y: 0 };
    const found: HTMLElement[] = [];
    for (const [axis, size, cross, span] of [["x", "w", "y", "h"], ["y", "h", "x", "w"]] as const) {
      let best = { d: reach, at: 0, o: null as Box | null };
      for (const o of others) for (const mine of [0, 0.5, 1]) for (const theirs of mine === 0.5 ? [0.5] : [0, 1]) {
        const at = o[axis] + o[size] * theirs, d = at - (b[axis] + b[size] * mine);
        if (Math.abs(d) < Math.abs(best.d)) best = { d, at, o };
      }
      if (!best.o) continue;
      out[axis] = best.d;
      const from = Math.min(b[cross], best.o[cross]) - 12, to = Math.max(b[cross] + b[span], best.o[cross] + best.o[span]) + 12;
      const line = el("i", axis);
      Object.assign(line.style, axis === "x" ? { left: `${best.at}px`, top: `${from}px`, height: `${to - from}px` } : { top: `${best.at}px`, left: `${from}px`, width: `${to - from}px` });
      found.push(line);
    }
    this.guides.replaceChildren(...found);
    return out;
  }

  // ---- moldura ----

  private resizing(knob: string): Gesture {
    const { ui } = this, { store } = ui, before = store.mark(), s = ui.selected!, seen = this.selectedBox()!;
    // As contas são no grupo de fora, reto; só o arrasto do dedo vem no ângulo da tela.
    const own = [...store.doc.groups, ...store.doc.items].find((n) => n.id === s.id)!, box = { x: own.x, y: own.y, w: seen.w, h: seen.h, rot: own.rot ?? 0 };
    const inner = isGroup(own) ? contentsOf(store.doc, own).map((n) => ({ n, x: n.x, y: n.y })) : [], outer = ((seen.rot - box.rot) * Math.PI) / 180;
    const node = this.shown.get(s.id)?.node, left = knob.includes("w"), top = knob.includes("n");
    const rad = (box.rot * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    // O canto oposto fica parado, mesmo com o item girado.
    const corner = (w: number, h: number, c: Point) => { const px = left ? w / 2 : -w / 2, py = top ? h / 2 : -h / 2; return { x: c.x + px * cos - py * sin, y: c.y + px * sin + py * cos }; };
    const fixed = corner(box.w, box.h, { x: box.x + box.w / 2, y: box.y + box.h / 2 });
    const sized = s.kind === "group" ? store.doc.groups.find((o) => o.id === s.id) : undefined;
    const homes = sized ? [...store.doc.groups, ...store.doc.items].filter((n) => isGroup(n) || (n.placed && n.type !== "stroke")).map((n) => [n, groupOf(store.doc, n)?.id] as const) : [];
    const turned = isTurned(store.doc), upTo = new Map(inner.map(({ n }) => { const up = around(store.doc, n); return [n, up.slice(0, up.indexOf(own as Group) + 1)] as const; }));
    const across = /[ew]/.test(knob), down = /[ns]/.test(knob);
    // Um grupo não fica menor que o que está nele.
    const low = sized ? Math.max(SMALL.h, ...inner.filter(({ n }) => n.in === undefined).map(({ n }) => { const b = footOf(n, this.flat(n).h); return b.y + b.h + 17 - own.y; })) : 0;
    const slim = Math.max(SMALL.w, ...inner.filter(({ n }) => n.wide && !n.own && n.in === undefined && groupOf(store.doc, n) === own).map(({ n }) => n.w + 34), ...(left ? [] : inner.filter(({ n }) => n.own && n.in === undefined && groupOf(store.doc, n) === own).map(({ n }) => { const b = footOf(n, this.flat(n).h); return b.x + b.w + 17 - own.x; })));
    const face = node?.firstElementChild as HTMLElement | undefined, chosen = isGroup(own) ? undefined : own.h;
    /** Tem imagem ou desenho, que preenche qualquer altura. Um texto pede a altura dele. */
    const stretchy = !isGroup(own) && (own.type === "stroke" || !!face?.querySelector(":scope > :is(.play, .thumb, .picture)"));
    const home = !isGroup(own) && own.type !== "stroke" ? groupOf(store.doc, own) : null;
    const cols = sized ? units(sized) : 0;
    const shot = !isGroup(own) && own.type === "image" ? face?.querySelector<HTMLElement>(":scope > .picture") : null, was = shot && { w: shot.offsetWidth, h: shot.offsetHeight, stretch: (own as Picture).stretch };
    /** Uma imagem muda inteira, sem corte nem sobra: a altura acompanha a largura. Com Shift, estica. */
    const scaled = (o: Picture, wide: number, high: number, free: boolean) => {
      const dw = across ? wide - box.w : 0, dh = down ? high - box.h : 0, { w, h } = was!;
      const k = across && down ? 1 + (dw * w + dh * h) / (w * w + h * h) : across ? 1 + dw / w : 1 + dh / h;
      o.w = Math.round(Math.min(1600, Math.max(24, free ? (across ? wide : box.w) : box.w + (k - 1) * w)));
      o.wide = true;
      node!.style.width = `${o.w}px`;
      delete o.h;
      delete o.stretch;
      sizeCard(face!, o);
      if (!free && !was!.stretch) return;
      o.stretch = true;
      const rest = node!.offsetHeight - shot!.offsetHeight;
      o.h = Math.round(free ? Math.min(2400, Math.max(rest + 8, down ? high : box.h)) : rest + (shot!.offsetWidth * h) / w);
      sizeCard(face!, o);
    };
    let pulled = false;
    return {
      move: (p, e) => {
        pulled = true;
        const { scale } = store.doc.view, sx = (p.x - this.start.x) / scale, sy = (p.y - this.start.y) / scale;
        const dx = sx * Math.cos(outer) + sy * Math.sin(outer), dy = -sx * Math.sin(outer) + sy * Math.cos(outer);
        const lx = across ? dx * cos + dy * sin : 0, ly = down ? -dx * sin + dy * cos : 0;
        const wide = box.w + (left ? -lx : lx), high = box.h + (top ? -ly : ly);
        const g = s.kind === "group" ? store.doc.groups.find((o) => o.id === s.id) : undefined, o = itemById(ui, s.id);
        if (g) {
          const w = across ? Math.round(Math.max(slim, wide)) : box.w, h = down ? Math.round(Math.max(low, high)) : box.h;
          if (down) g.tall = Math.round(Math.max(SMALL.h, high));
          if (across) { delete g.base; g.wide = true; } // a largura agora é a que a pessoa está dando
          Object.assign(g, { w, h, x: Math.round(left ? box.x + box.w - w : box.x), y: Math.round(top ? box.y + box.h - h : box.y) });
          if (g.rot) {
            const c = corner(w, h, { x: 0, y: 0 }), by = { x: fixed.x - c.x - w / 2 - g.x, y: fixed.y - c.y - h / 2 - g.y };
            g.x += by.x; g.y += by.y;
            for (const k of inner) { k.n.x = k.x + by.x; k.n.y = k.y + by.y; }
          }
          Object.assign(node?.style ?? {}, { width: `${w}px`, height: `${h}px` });
          this.seat(node, pose(g, turned ? around(store.doc, g) : []));
          if (turned) for (const { n } of inner) this.seat(this.shown.get(n.id)?.node, pose(this.flat(n), [...upTo.get(n)!, ...around(store.doc, g)]));
        } else if (o && node && face) {
          const least = o.type === "stroke" ? 16 : 48;
          if (o.type === "image") scaled(o, wide, high, e.shiftKey);
          else {
            if (across) {
              if (o.type === "text" && !o.wrap) o.wrap = true; // puxar a borda volta a quebrar linhas
              o.w = Math.round(Math.min(1600, Math.max(least, wide)));
              if (o.type !== "stroke") o.wide = true;
              node.style.width = `${o.w}px`;
              node.querySelector(".md")?.classList.remove("nowrap");
            }
            if (across && down && e.shiftKey) o.h = Math.round((o.w * box.h) / box.w);
            else if (down) o.h = Math.round(Math.min(2400, Math.max(o.type === "stroke" ? 16 : 24, high)));
            else o.h = stretchy ? Math.round(box.h) : chosen;
            sizeCard(face, o);
            if (o.type !== "stroke" && o.h && node.offsetHeight > o.h) {
              if (stretchy) o.h = node.offsetHeight;
              else if (down) { delete o.h; sizeCard(face, o); }
            }
          }
          const h = node.offsetHeight, w = node.offsetWidth, now = corner(w, h, { x: 0, y: 0 });
          o.x = Math.round(fixed.x - now.x - w / 2);
          o.y = Math.round(fixed.y - now.y - h / 2);
          this.seat(node, this.poseOf(o));
          // Nas colunas, ele já aparece onde vai ficar, e os outros abrem espaço.
          if (home) { const d = structuredClone(store.doc); d.items.find((n) => n.id === o.id)!.in = home.id; tidyInside(d, ui.height, true); this.showAt(d, new Set()); }
        }
        this.placeBar();
      },
      end: () => {
        if (!pulled) {
          // Duplo clique na alça: volta à altura do conteúdo e, nas colunas, à largura delas.
          if (this.twice(`knob ${s.id}`)) store.change((d) => { const n = [...d.groups, ...d.items].find((o) => o.id === s.id); if (!n) return; if (isGroup(n)) delete n.tall; else { delete n.h; if (n.type === "image") delete n.stretch; } if (across) delete n.wide; });
          return;
        }
        // Muito largo, o meio dele pode passar da borda: continua sendo do grupo.
        if (home) own.in = home.id;
        if (own.own) own.drop = true;
        // Encolher o grupo rearruma o que está nele, em vez de deixar cartões para fora.
        for (const [n, id] of homes) if (id) n.in = id;
        // Outro número de colunas: os cartões se espalham de novo por elas.
        if (sized && units(sized) !== cols) for (const [n, id] of homes) if (id === sized.id && !n.own) n.flow = true;
        store.commit(before);
      },
    };
  }

  private turning(): Gesture {
    const { ui } = this, before = ui.store.mark(), box = this.selectedBox()!, { doc } = ui.store, o = [...doc.groups, ...doc.items].find((n) => n.id === ui.selected!.id)!;
    const outer = box.rot - (o.rot ?? 0), inner = isGroup(o) ? contentsOf(doc, o) : [], chains = new Map([o, ...inner].map((n) => [n, around(doc, n)]));
    const c = this.toScreen({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
    return {
      move: (p, e) => {
        let deg = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI - 90; // a alça fica embaixo
        const near = Math.round(deg / 45) * 45;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        else if (Math.abs(deg - near) < 4) deg = near;
        turn(o, deg - outer, inner);
        for (const [n, chain] of chains) this.seat(this.shown.get(n.id)?.node, this.poseOf(n, doc, chain));
        this.placeBar();
      },
      end: () => ui.store.commit(before),
    };
  }

  // ---- criar ----

  private grouping(at: Point): Gesture {
    const ghost = el("div", "group ghost");
    let box = { x: at.x, y: at.y, w: 0, h: 0 };
    this.world.append(ghost);
    return {
      move: (p) => {
        const q = this.toWorld(p);
        box = { x: Math.min(at.x, q.x), y: Math.min(at.y, q.y), w: Math.abs(q.x - at.x), h: Math.abs(q.y - at.y) };
        Object.assign(ghost.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      },
      end: (moved) => {
        ghost.remove();
        // Um clique sem arrastar cria um grupo de tamanho padrão.
        const size = moved && box.w > 60 && box.h > 60 ? { w: Math.max(200, box.w), h: Math.max(110, box.h) } : { w: GROUP_W, h: 277 };
        const c = this.modelAt({ x: box.x + size.w / 2, y: box.y + size.h / 2 });
        this.addGroup({ x: c.x - size.w / 2, y: c.y - size.h / 2, ...size });
      },
    };
  }
  /** Com Ctrl: o clique põe ou tira da seleção, e arrastar pelo vazio seleciona uma área. */
  private picking(at: Point, node: HTMLElement | null, header: boolean): Gesture {
    const { ui } = this, { doc } = ui.store, had = new Set(ui.picked.size ? ui.picked : ui.selected ? [ui.selected.id] : []), id = node?.dataset.id ?? "";
    const own = [...doc.groups, ...doc.items].find((n) => n.id === id);
    const add = (n: Thing) => { // quem está em volta ou dentro dele sai: um grupo leva o que tem
      const near = new Set<Thing>(isGroup(n) ? contentsOf(doc, n) : []);
      for (let g = groupOf(doc, n); g; g = groupOf(doc, g)) near.add(g);
      return [...[...had].filter((k) => ![...near].some((o) => o.id === k)), n.id];
    };
    const toggle = () => { if (own) ui.pick(had.has(id) ? [...had].filter((k) => k !== id) : add(own)); };
    if (own && (!isGroup(own) || header)) {
      let drag: Gesture | null = null;
      return {
        move: (p, e) => {
          if (!drag) { if (!had.has(id)) ui.pick(add(own)); drag = this.dragging(isGroup(own) ? "group" : "item", id); }
          drag.move(p, e);
        },
        end: (moved) => (drag ? drag.end(moved) : toggle()),
      };
    }
    const area = el("div", "marquee");
    let box = { x: at.x, y: at.y, w: 0, h: 0 };
    return {
      move: (p) => {
        const q = this.toWorld(p);
        box = { x: Math.min(at.x, q.x), y: Math.min(at.y, q.y), w: Math.abs(q.x - at.x), h: Math.abs(q.y - at.y) };
        Object.assign(area.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
        if (!area.isConnected) this.world.append(area);
      },
      end: (moved) => {
        area.remove();
        if (!moved) return toggle();
        // Um cartão entra quando a área encosta nele; um grupo, só inteiro.
        const seen = [...doc.groups, ...doc.items.filter((o) => o.placed)].filter((n) => this.shown.has(n.id));
        ui.pick([...had, ...seen.filter((n) => {
          const b = cover(this.poseOf(n));
          return isGroup(n) ? b.x >= box.x && b.y >= box.y && b.x + b.w <= box.x + box.w && b.y + b.h <= box.y + box.h
            : b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y;
        }).map((n) => n.id)]);
      },
    };
  }

  addGroup(box: Box, fill?: (d: Doc, g: Group) => void) {
    const { ui } = this;
    const g: Group = { id: newId(), name: "", color: nextColor(ui.store.doc), x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
    ui.tool = "select";
    ui.selected = { kind: "group", id: g.id };
    this.naming = g.id;
    ui.store.change((d) => {
      if (fill) hold(d); // o que já está ali em volta não entra no grupo novo por acaso
      d.groups.push(g);
      fill?.(d, g);
    });
  }

  private drawing(at: Point, e: PointerEvent): Gesture {
    const { ui } = this, pressure = (ev: PointerEvent) => (ev.pointerType === "pen" ? ev.pressure || 0.5 : 0.5);
    const ink: Ink = { points: [[at.x, at.y, pressure(e)]], color: settings.ink, size: settings.size, brush: settings.brush };
    const layer = svg("ink live"), path = inkNode(ink);
    layer.append(path);
    this.world.append(layer);
    return {
      move: (p, ev) => {
        for (const c of ev.getCoalescedEvents?.() ?? []) { const q = this.worldAt(c); ink.points.push([+q.x.toFixed(1), +q.y.toFixed(1), +pressure(c).toFixed(2)]); }
        const q = this.toWorld(p), last = ink.points[ink.points.length - 1];
        if (last[0] !== +q.x.toFixed(1) || last[1] !== +q.y.toFixed(1)) ink.points.push([+q.x.toFixed(1), +q.y.toFixed(1), +pressure(ev).toFixed(2)]);
        path.setAttribute("d", inkPath(ink));
      },
      end: (moved) => {
        layer.remove();
        if (!moved) return;
        // Num grupo girado, o traço é guardado como o resto do grupo: nas contas dele reto.
        const { doc } = ui.store, s = newStroke([ink]), g = groupUnder(doc, { x: s.x + s.w / 2, y: s.y + s.bh / 2 });
        ink.points = ink.points.map(([x, y, p]) => { const q = within(doc, g, { x, y }); return [+q.x.toFixed(1), +q.y.toFixed(1), p]; });
        ui.store.change((d) => d.items.push(newStroke([ink])));
      },
    };
  }

  private move(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.pan(mid.x - this.pinch.mid.x, mid.y - this.pinch.mid.y);
      if (this.pinch.dist > 0) this.zoomBy(dist / this.pinch.dist, mid);
      this.pinch = { dist, mid };
      return;
    }
    if (!this.gesture) return;
    if (!this.moved) {
      if (Math.hypot(p.x - this.start.x, p.y - this.start.y) < (this.ui.tool === "draw" ? 1 : e.pointerType === "mouse" ? 4 : 9)) return;
      this.moved = true;
      this.root.setPointerCapture(e.pointerId);
    }
    this.gesture.move(p, e);
  }

  private up(e: PointerEvent) {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pointers.size < 2) this.pinch = null;
    const g = this.gesture;
    this.gesture = null;
    g?.end(this.moved);
    if (e.type === "pointercancel") { this.moved = false; return; }
    // O clique vem logo depois; passado ele, o próximo clique volta a valer.
    setTimeout(() => (this.moved = false), 50);
  }
}
