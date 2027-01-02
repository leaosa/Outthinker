import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Board } from "./board";
import { boards, fromBase64, inApp, isLinux } from "./boards";
import { readText, readTransfer, type Captured } from "./capture";
import { measurer, metaOf, mini, nameMeasurer } from "./card";
import { compactSoon } from "./compact";
import { openCropper } from "./crop";
import { button, el, iconButton } from "./dom";
import { TextEditor } from "./editor";
import { icon } from "./icons";
import { decodeDataUrl, isVideoFile, mediaUrl, mimeOf, readMedia, saveMedia } from "./media";
import { BoardMenu } from "./menu";
import { boardName, CARD_W, contentsOf, count, freeSpot, fold, groupOf, hostOf, isGroup, measureNames, membersOf, newId, newPage, newPicture, newText, newVideo, nextColor, placeInGroup, readTakeout, removeAll, restore, titleOf, toggleFold, wordsOf, type Doc, type Item, type Node } from "./model";
import { BRUSHES, drawOptions, textOptions, type TextStyle } from "./options";
import { ALL_MAX, details, inbox, inboxOf } from "./panel";
import { trashPanel } from "./trash";
import { Popup, shortcuts, type Entry } from "./popup";
import { turn } from "./pose";
import { loadMeaning } from "./meaning";
import { download, getPreview, videoAbout, videoInfo } from "./preview";
import { hasText, Receive, readable, screenshot } from "./receive";
import { GRIDS, setting, settings, type Grid } from "./settings";
import { Sketch } from "./sketch";
import { Store } from "./store";
import { categories, isOwnName, learnFooters, suggest } from "./suggest";
import { byReading, landing, tidy, tidyInside } from "./tidy";
import { setupTitlebar } from "./titlebar";
import { createNote, itemById, type Point, type Tool, type Ui } from "./ui";
import { checkForUpdate } from "./updates";
import { grid, newShelf } from "./views";
import { Watch } from "./watch";
import { watchUrl, type VideoRef } from "./youtube";

const app = document.querySelector<HTMLElement>("#app")!;
const stage = el("main", "stage");
const scroll = el("div", "scroll");
const side = el("aside", "panel glass");
const scrim = el("div", "scrim");
scrim.addEventListener("click", () => (ui.trash ? ui.showTrash(false) : ui.deselect()));
const status = el("footer", "status");
const toast = el("div", "toast");
toast.setAttribute("role", "status");
toast.hidden = true;

const store = new Store(() => refresh(), () => renderStatus());
const narrow = matchMedia("(max-width: 760px)");
const patch = (id: string, fn: (o: Item) => void) => store.change((d) => { const o = d.items.find((i) => i.id === id); if (o) fn(o); });

const ui: Ui = {
  store,
  tool: "select",
  compact: narrow.matches,
  free: false,
  query: "",
  selected: null,
  picked: new Set(),
  detail: null,
  trash: false,
  editing: null,
  hints: new Map(),
  height: () => 0,
  refresh,
  select(kind, id) { ui.picked.clear(); ui.selected = { kind, id }; if (ui.detail !== id) ui.detail = null; refresh(); },
  deselect() { if (ui.selected || ui.picked.size) { ui.selected = null; ui.picked.clear(); ui.detail = null; refresh(); } },
  pick(ids) {
    const want = new Set(ids), { doc } = store, all: Node[] = [...doc.groups, ...doc.items.filter((o) => o.placed)];
    const inner = new Set(doc.groups.filter((g) => want.has(g.id)).flatMap((g) => contentsOf(doc, g)));
    const list = all.filter((n) => want.has(n.id) && !inner.has(n));
    ui.picked = new Set(list.length > 1 ? list.map((n) => n.id) : []);
    ui.selected = list.length === 1 ? { kind: isGroup(list[0]) ? "group" : "item", id: list[0].id } : null;
    ui.detail = null;
    refresh();
  },
  removePicked() {
    const ids = [...ui.picked];
    ui.picked.clear();
    erase(ids);
  },
  groupPicked() {
    const { doc } = store, list = byReading<Node>([...doc.groups, ...doc.items].filter((n) => ui.picked.has(n.id)));
    if (list.length < 2) return;
    // Todos no mesmo grupo: o novo nasce dentro dele. Senão, nasce solto, no primeiro espaço livre perto deles.
    const homes = new Set(list.map((n) => groupOf(doc, n))), home = homes.size === 1 ? [...homes][0] : null;
    // Arrumados à mão: o grupo nasce em volta deles, do jeito que estão.
    if (homes.size === 1 && !home?.rot && list.every((n) => n.own && !n.rot)) {
      const x = Math.min(...list.map((n) => n.x)), y = Math.min(...list.map((n) => n.y));
      const w = Math.max(...list.map((n) => n.x + n.w)) - x, h = Math.max(...list.map((n) => n.y + (isGroup(n) ? n.h : ui.height(n, n.w)))) - y;
      ui.picked.clear();
      return board.addGroup({ x: x - 17, y: y - 47, w: w + 34, h: h + 64 }, (_, g) => {
        Object.assign(g, { in: home?.id ?? "", own: true, drop: true });
        for (const n of list) n.in = g.id;
      });
    }
    const w = Math.max(widthFor(list.length), ...list.map((n) => (isGroup(n) ? n.w + 34 : 0)));
    const tall = list.reduce((s, n) => s + (isGroup(n) ? n.h * 2 : ui.height(n, CARD_W)) + 14, 0) / Math.max(1, Math.round(w / (CARD_W + 20)));
    const from = { x: Math.min(...list.map((n) => n.x)), y: Math.min(...list.map((n) => n.y)) };
    const rest = { ...doc, groups: doc.groups.filter((g) => !list.includes(g)), items: doc.items.filter((o) => !list.includes(o) && !list.some((n) => isGroup(n) && contentsOf(doc, n).includes(o))) };
    ui.picked.clear();
    board.addGroup({ ...(home ? from : freeSpot(rest, w, tall + 64, from, ui.height)), w, h: 140 }, (d, g) => {
      g.in = home?.id ?? "";
      for (const n of list) placeInGroup(d, n, g);
    });
  },
  setTool(tool) { ui.tool = tool; if (tool !== "select") { ui.selected = null; ui.picked.clear(); } refresh(); },
  addNote() {
    if (watch.open) return;
    createNote(ui, spotFor(CARD_W, 90));
  },
  editText(item, at) {
    const o = item?.type === "text" ? item : null;
    const world = at ?? (o ? { x: o.x, y: o.y } : spotFor(CARD_W, 90)), s = board.toScreen(o ? board.poseOf(o) : world);
    editor.show(o, world, { x: Math.max(80, Math.min(s.x, board.room - 490)), y: Math.max(86, Math.min(s.y, stage.clientHeight - 290)) });
    refresh();
  },
  async cropImage(id) {
    const o = itemById(ui, id);
    if (o?.type !== "image") return;
    const url = await mediaUrl(store.id, o.src);
    const crop = await openCropper(url, o.crop, isVideoFile(o.src));
    if (crop) patch(id, (p) => { if (p.type === "image") { delete p.h; delete p.stretch; if (crop === "reset") delete p.crop; else p.crop = crop; } });
  },
  async readImage(id) {
    const o = itemById(ui, id);
    if (o?.type !== "image") return;
    try {
      const file = o.crop ? await croppedPng(o) : new Blob([(await readMedia(store.id, o.src)) as BlobPart], { type: mimeOf(o.src) });
      receive.read(file, groupOf(store.doc, o));
      syncBack();
    } catch { say("Não consegui abrir esta imagem."); }
  },
  watch: (video, at) => watch.show(video.id, at),
  open(url) {
    if (!/^https?:\/\//i.test(url)) return;
    if (inApp) void invoke("open_url", { url }).catch((e) => say(`Não consegui abrir o link. ${e}`));
    else window.open(url, "_blank", "noopener");
  },
  place(item, groupId) {
    store.change((d) => {
      const o = d.items.find((i) => i.id === item.id), g = d.groups.find((i) => i.id === groupId);
      if (!o) return;
      if (g) placeInGroup(d, o, g);
      else { o.placed = false; delete o.in; Object.assign(o, spotFor(o.w, ui.height(o, o.w)), { placed: true }); }
      toFront(d.items, o);
    });
    if (!ui.compact) ui.selected = null;
    if (onBoard()) afterRender = () => { const o = itemById(ui, item.id); if (o) board.reveal(o); };
  },
  unplace(item) { patch(item.id, (o) => { o.placed = false; delete o.own; }); },
  remove(_, id) {
    if (ui.selected?.id === id) ui.selected = null;
    erase([id]);
  },
  showTrash(on) { Object.assign(ui, { trash: on, detail: null }); if (on) { ui.selected = null; ui.picked.clear(); } refresh(); },
  restore(id) {
    let back: Node | null = null;
    store.change((d) => { back = restore(d, id, ui.height); });
    if (!back) return;
    const now = back as Node, waits = !isGroup(now) && !now.placed;
    if (onBoard() && !waits) afterRender = () => board.reveal(now);
    say(waits ? "De volta em Para organizar." : "De volta no quadro.", "Desfazer", store.undo);
  },
  purge(id) {
    const n = id ? 1 : store.doc.trash?.length ?? 0;
    store.change((d) => { d.trash = id ? d.trash?.filter((t) => t.id !== id) : []; });
    if (n) say(id ? "Apagado de vez." : "Lixeira vazia.", "Desfazer", store.undo);
  },
  turn(by) {
    const ids = new Set(ui.picked.size ? ui.picked : ui.selected ? [ui.selected.id] : []);
    store.change((d) => { for (const n of [...d.groups, ...d.items]) if (ids.has(n.id)) turn(n, by === undefined ? 0 : (n.rot ?? 0) + by, isGroup(n) ? contentsOf(d, n) : []); });
  },
  turnMenu(at) {
    popup.show(at, ui.compact, () => [
      { title: "Girar" },
      { choices: [["−15°", -15], ["+15°", 15], ["−90°", -90], ["+90°", 90]].map(([label, by]) => ({ label: String(label), on: false, run: () => ui.turn(Number(by)) })) },
      { icon: "check", text: "Endireitar", run: () => ui.turn() },
    ]);
  },
  copy: (item) => void copyItem(item),
  stack(item, front) {
    store.change((d) => { const o = d.items.find((i) => i.id === item.id); if (o) { toFront(d.items, o); if (!front) d.items.unshift(d.items.pop()!); } });
  },
  fold(id) {
    const g = store.doc.groups.find((o) => o.id === id);
    if (!g) return;
    folding = true;
    store.change((d) => toggleFold(d, g));
    folding = false;
  },
  toggleGif(id) {
    if (!settings.gifs) { setting({ gifs: true }); patch(id, (o) => { if (o.type === "image") delete o.paused; }); refresh(); }
    else patch(id, (o) => { if (o.type === "image") { if (o.paused) delete o.paused; else o.paused = true; } });
  },
  toggleAuto() {
    if (!store.doc.auto || unsorted()) return organize("Tudo em colunas. O que você mover se encaixa de novo.");
    store.change((d) => { d.auto = false; });
    say("O que está solto fica onde você soltar. Dentro dos grupos, a grade arruma só o que você não puser à mão.", "Desfazer", store.undo);
  },
  regrid(ids) {
    const all = [...store.doc.groups, ...store.doc.items].filter((n) => n.own && (!ids || ids.includes(n.id))).map((n) => n.id);
    store.change((d) => { for (const n of [...d.groups, ...d.items]) if (all.includes(n.id)) delete n.own; });
    if (all.length) say(all.length > 1 ? `${all.length} de volta na grade.` : "De volta na grade.", "Desfazer", store.undo);
  },
  placeAll: () => organize(""),
  want,
  menu: (at, item) => showMenu(at, item),
  say,
};
ui.height = measurer(ui);
measureNames(nameMeasurer());
/** A mudança em curso é só de altura (abrir ou minimizar um grupo, conferir um quadro que abriu): nada pode sair do lugar (ver tidy.ts). */
let folding = false;
store.tidy = (doc) => (doc.auto ? tidy(doc, ui.height, ui.compact ? 0.6 : 2.4, folding) : tidyInside(doc, ui.height));
let afterRender: (() => void) | null = null;
/** Chegou um título ou imagem: o cartão mudou de altura e as colunas precisam se ajustar. */
let resized = false;
/** Um quadro acabou de abrir: a letra deste aparelho pode dar outra altura aos cartões, e os grupos acompanham. */
let opened = true;

const board = new Board(ui);
board.newNote = (at) => createNote(ui, { x: at.x - 20, y: at.y - 20 });
const editor = new TextEditor(ui);
board.root.append(editor.root);
editor.onPick = () => renderOptions();
let relay: string | null = null;
const watch = new Watch(ui, (yt) => ui.open(watchUrl(yt)), () => relay);
const popup = new Popup();
const receive = new Receive(ui, popup, (items) => {
  if (items.some((o) => !o.placed) && !ui.compact) { ui.trash = false; setting({ panel: true }); }
  const o = items.find((i) => i.placed);
  if (o && onBoard()) afterRender = () => board.reveal(o);
  say(items.length > 1 ? `${count(items.length)} guardados.` : o ? "Guardado no quadro." : "Guardado em Para organizar.", "Desfazer", store.undo);
  refresh();
});
/** Abre a leitura com o que chegou: texto, prints ou os dois. */
function bring(text: string, files: Blob[]) {
  receive.take(text, files);
  setTimeout(syncBack);
}
const sketch = new Sketch((o) => { store.change((d) => { Object.assign(o, freeSpot(d, o.w, o.bh, { x: 0, y: 0 }, ui.height)); d.items.push(o); }); say("Desenho guardado no quadro.", "Desfazer", store.undo); });
const menu = new BoardMenu(ui, () => {
  Object.assign(ui, { selected: null, detail: null, trash: false, editing: null, tool: "select" });
  opened = true;
  panelScroll.clear();
  asked.clear();
  readOnce.clear();
  late.clear();
  organizing = null;
  scroll.scrollTop = 0;
  clearSearch();
}, () => renderName(), (f) => void takeFiles([f]));

const onBoard = () => !ui.compact || ui.free;
const spotFor = (w: number, h: number): Point => (onBoard() ? board.visibleSpot(w, h) : freeSpot(store.doc, w, h, { x: 0, y: 0 }, ui.height));
const toFront = (items: Item[], o: Item) => items.push(...items.splice(items.indexOf(o), 1));

// ---- organizar ----

/**
 * Cartões à espera do título ou da descrição, e o grupo em que o app os deixou enquanto isso. Quando tudo chega, a
 * categoria deles é escolhida de novo, a não ser que a pessoa já tenha mudado o cartão de lugar.
 */
const late = new Map<string, string | undefined>();
/** Grupos criados desde que a pessoa pediu para organizar. Quando os títulos chegam, eles são refeitos. */
let organizing: Set<string> | null = null;
const untitled = (o: Item) => (o.type === "video" || (o.type === "page" && settings.previews)) && !o.title;
const lacksAbout = (o: Item) => settings.previews && o.type === "video" && o.about === undefined && !readOnce.has(keyOf(o));
/** Ainda dá para saber mais deste item pela internet? */
const unknown = (o: Item) => inApp && navigator.onLine && (untitled(o) || lacksAbout(o)) && asked.get(keyOf(o)) !== false;

/** Põe cada item no grupo que combina e cria as categorias que faltam. Devolve quantas criou. */
function sortInto(d: Doc, fresh: Item[]): number {
  learnFooters(d.items);
  const left: Item[] = [], blank: Item[] = [];
  for (const o of fresh) {
    if (untitled(o) && unknown(o)) { blank.push(o); continue; }
    const g = suggest(d, o);
    if (g) placeInGroup(d, o, g);
    else left.push(o);
  }
  // O que já estava solto ajuda a formar uma categoria nova, mas sozinho não sai do lugar.
  const loose = d.items.filter((o) => o.placed && o.type !== "stroke" && !o.own && !fresh.includes(o) && !unknown(o) && !groupOf(d, o));
  let made = 0;
  for (const c of categories([...left, ...loose], d.groups.map((g) => g.name))) {
    if (!c.items.some((o) => left.includes(o))) continue;
    let g = d.groups.find((o) => fold(o.name) === fold(c.name));
    if (!g) d.groups.push((g = { id: newId(), name: c.name, color: nextColor(d), x: 0, y: 1e6 + made++ * 1000, w: widthFor(c.items.length), h: 140 }));
    for (const o of c.items) placeInGroup(d, o, g);
  }
  toTop([...blank, ...left.filter((o) => !groupOf(d, o))]);
  return made;
}
/** Categoria grande abre mais colunas, para não virar uma tira comprida. */
const widthFor = (n: number) => (n <= 6 ? 2 : n <= 12 ? 3 : n <= 16 ? 4 : 5) * (CARD_W + 20) - 20;

/** Pede o que falta saber destes itens. */
function lookUp(items: Item[]): number {
  const list = items.filter(unknown);
  for (const o of list) { late.set(o.id, groupOf(store.doc, o)?.id); want(o); }
  return list.length;
}
/** Chegou tudo que ia chegar: escolhe de novo a categoria do que estava à espera. */
function settle() {
  if (!late.size) return;
  let made = 0;
  if (store.doc.auto) store.live((d) => {
    // Organizando tudo, começa de novo com o que se sabe agora. Senão, só mexe no que estava à espera e ninguém moveu.
    const again = d.groups.filter((g) => organizing?.has(g.id) && !g.own && !membersOf(d, g).some((o) => o.own)), had = new Set([...late.values(), ...again.map((g) => g.id)]);
    const list = [...new Set([...again.flatMap((g) => membersOf(d, g)), ...d.items.filter((o) => late.has(o.id) && o.placed && !o.own && groupOf(d, o)?.id === late.get(o.id))])];
    for (const o of list) o.placed = false;
    // Só some o grupo que o próprio app criou.
    d.groups = d.groups.filter((g) => !again.includes(g) && (!had.has(g.id) || !isOwnName(g.name) || membersOf(d, g).length));
    made = sortInto(d, list);
  });
  late.clear();
  resized = true;
  if (organizing) { afterRender = board.fit; say(made ? `Tudo organizado, com ${news(made)}.` : "Tudo organizado.", "Desfazer", store.undo); }
  organizing = null;
  refresh();
}
const news = (n: number) => `${n} ${n === 1 ? "categoria nova" : "categorias novas"}`;

/** Leva tudo que está sem grupo para uma categoria e liga as colunas. Um passo só no desfazer. */
function organize(text: string) {
  const inbox = inboxOf(ui).slice(0, ALL_MAX);
  const old = new Set(store.doc.groups.map((g) => g.id));
  let made = 0, list: Item[] = [];
  store.change((d) => {
    d.auto = true;
    list = [...inbox, ...looseOf(d)];
    made = sortInto(d, list);
  });
  const kept = [...store.doc.groups, ...store.doc.items].filter((n) => n.own && !groupOf(store.doc, n)).length;
  organizing = lookUp(list) ? new Set(store.doc.groups.filter((g) => !old.has(g.id)).map((g) => g.id)) : null;
  ui.selected = null;
  afterRender = board.fit;
  if (organizing) say("Lendo os títulos e as descrições para escolher as categorias.", "Desfazer", store.undo);
  else if (kept) say(`Organizado. ${kept > 1 ? `${kept} que você posicionou ficaram` : "O que você posicionou ficou"} no lugar.`, "Arrumar também", () => { ui.regrid(); organize("Tudo em colunas."); });
  else say(made ? `Tudo organizado, com ${news(made)}.` : text || `${count(inbox.length)} no quadro.`, "Desfazer", store.undo);
}
const looseOf = (d: Doc) => d.items.filter((o) => o.placed && !o.own && o.type !== "stroke" && !groupOf(d, o));
/** Ainda há o que organizar? Um item solto que não combina com nada não conta. */
function unsorted(): boolean {
  if (inboxOf(ui).length) return true;
  const d = store.doc, loose = looseOf(d);
  return loose.some((o) => suggest(d, o)) || categories(loose, d.groups.map((g) => g.name)).length > 0;
}

/** Apaga e conta o que foi junto, para um grupo minimizado não levar nada sem avisar. */
function erase(ids: string[]) {
  let gone: Node[] = [];
  store.change((d) => { gone = removeAll(d, ids); });
  const groups = gone.filter(isGroup).length, items = gone.length - groups;
  const what = [groups && `${groups} ${groups === 1 ? "grupo" : "grupos"}`, items && count(items)].filter(Boolean).join(" e ");
  if (what) say(`${what} na lixeira.`, "Desfazer", store.undo);
}
/** No automático, o que chega sem grupo entra antes de tudo que está solto. */
const toTop = (list: Item[]) => list.forEach((o, i) => Object.assign(o, { x: i, y: -1e6, placed: true }));

// ---- títulos e prévias, no máximo 4 pedidos por vez ----

/** O que já foi pedido neste quadro. Falso: não deu, tenta de novo quando a internet voltar. */
const asked = new Map<string, boolean>();
/** Vídeos cuja página já foi lida: sem descrição lá, não adianta pedir de novo. */
const readOnce = new Set<string>();
const queue: (() => Promise<void>)[] = [];
let busy = 0;

const keyOf = (o: Item) => (o.type === "video" ? o.yt : o.type === "page" ? o.url : "");

function want(item: Item, fresh = false) {
  const key = keyOf(item);
  if (!key || !inApp || (!fresh && (asked.has(key) || !(untitled(item) || lacksAbout(item))))) return;
  asked.set(key, true);
  const from = store.id;
  queue.push(async () => {
    if (from !== store.id) return;
    let fields: Partial<Item> | null = null;
    if (item.type === "video") {
      const info = item.title && !fresh ? { title: item.title, channel: item.channel } : await videoInfo(item.yt);
      if (info && (fresh || lacksAbout(item))) {
        readOnce.add(key);
        // O título aparece logo; a descrição, que é uma página inteira, vem em seguida.
        if (!item.title && from === store.id) { store.live((d) => d.items.forEach((o) => { if (keyOf(o) === key) Object.assign(o, info); })); resized = true; refresh(); }
        fields = { ...info, ...(await videoAbout(item.yt)) };
      } else fields = info;
    } else {
      const p = await getPreview(key);
      if (p) {
        const raw = p.image ? decodeDataUrl(p.image) : null;
        const image = raw ? (await saveMedia(from, raw.bytes, raw.mime).catch(() => null))?.src : undefined;
        fields = { title: p.title, desc: p.description.slice(0, 400), site: p.site || hostOf(key), ...(image && { image }) };
      }
    }
    if (from !== store.id) return;
    if (!fields) { asked.set(key, false); if (fresh) say("Não consegui buscar a prévia deste link."); return; }
    asked.delete(key); // desfazer pode trazer o item de volta sem título
    store.live((d) => d.items.forEach((o) => { if (keyOf(o) === key) Object.assign(o, fields); }));
    resized = true;
    refresh();
    if (fresh) say("Prévia atualizada.");
  });
  pump();
}
function pump() {
  while (busy < 4 && queue.length) {
    busy++;
    void queue.shift()!().catch(() => {}).finally(() => { busy--; pump(); if (!busy) settle(); });
  }
}
window.addEventListener("online", () => {
  for (const [key, ok] of asked) if (!ok) asked.delete(key);
  readOnce.clear();
  refresh();
});

// ---- entrada: colar, soltar, compartilhar ----

/** Guarda o que chegou. Com `at`, vai direto para aquele ponto do quadro; sem, espera em "Para organizar". */
async function add(c: Captured, at?: Point, shared = false): Promise<boolean> {
  const fresh: Item[] = [];
  let seen: Item | undefined, failed = 0;
  const from = store.id;
  const addVideo = (v: VideoRef) => {
    const have = store.doc.items.find((o) => o.type === "video" && o.yt === v.id);
    if (have) seen = have;
    else fresh.push(newVideo(v.id, { moments: v.start ? [{ t: v.start, label: "" }] : [] }));
  };
  const addPage = (url: string) => {
    const have = store.doc.items.find((o) => o.type === "page" && o.url === url);
    if (have) seen = have;
    else fresh.push(newPage(url));
  };
  c.videos.forEach(addVideo);
  c.urls.forEach(addPage);
  for (const src of c.images) {
    try {
      let bytes: Uint8Array, mime: string;
      if (typeof src !== "string") [bytes, mime] = [new Uint8Array(await src.arrayBuffer()), src.type];
      else {
        const data = src.startsWith("data:") ? src : await download(src);
        const raw = data && decodeDataUrl(data);
        if (!raw) { if (/^https?:/i.test(src)) addPage(src); else failed++; continue; }
        ({ bytes, mime } = raw);
      }
      if (bytes.length > 60 * 1024 * 1024) throw new Error("arquivo grande demais");
      const m = await saveMedia(from, bytes, mime);
      fresh.push(newPicture(m.src, m.nw, m.nh, { tint: m.tint, ...(m.animated && { animated: true }) }));
    } catch { failed++; }
  }
  if (from !== store.id) return false; // trocou de quadro no meio
  const bare = c.text.replace(/\bhttps?:\/\/\S+/gi, "").replace(/\[([^\]]*)\]\(\S*\)?/g, "$1").trim();
  const only = fresh.length === 1 ? fresh[0] : null;
  if (bare && !(shared && (fresh.length || seen))) {
    if (only && bare.length <= 80 && "why" in only) only.why = bare;
    else fresh.push(newText({ md: c.text, wrap: settings.wrap, font: settings.font }));
  }
  if (fresh.length) {
    store.change((d) => {
      let y = at?.y ?? 0;
      for (const o of fresh) {
        if (at) { Object.assign(o, { x: Math.round(at.x), y: Math.round(y), placed: true }); y += ui.height(o, o.w) + 14; }
        d.items.push(o);
      }
      if (d.auto && !at) sortInto(d, fresh);
    });
    if (store.doc.auto && !at) lookUp(fresh);
  }
  const last = fresh[0] ?? seen;
  if (last && at) ui.selected = { kind: "item", id: last.id };
  else if (last && seen && !fresh.length) {
    ui.selected = { kind: "item", id: last.id };
    if (last.placed && onBoard()) afterRender = () => board.reveal(last);
  }
  if (fresh.length && !at && !ui.compact) { ui.trash = false; setting({ panel: true }); }
  if (fresh.length) say(at || store.doc.auto ? "Guardado no quadro." : fresh.length > 1 ? `${count(fresh.length)} em Para organizar.` : "Guardado em Para organizar.", "Desfazer", store.undo);
  else if (seen) say("Isto já está guardado neste quadro.");
  else if (failed) say("Não consegui abrir esta imagem.");
  refresh();
  return fresh.length > 0 || !!seen || failed > 0;
}

function importCsv(text: string) {
  const rows = readTakeout(text), have = new Set(store.doc.items.map((o) => (o.type === "video" ? o.yt : "")));
  const fresh = rows.filter((r) => !have.has(r.yt)), skipped = rows.length - fresh.length;
  const videos = fresh.map((r) => newVideo(r.yt, r.addedAt ? { addedAt: r.addedAt } : {}));
  if (videos.length) store.change((d) => {
    d.items.push(...videos);
    if (d.auto) sortInto(d, videos);
  });
  if (store.doc.auto) lookUp(videos);
  say(!rows.length ? "Não encontrei vídeos neste arquivo. Use o CSV da playlist do Google Takeout." : `${fresh.length} vídeos importados${skipped ? `, ${skipped} já estavam aqui` : ""}.`);
}

/** Arquivos soltos ou escolhidos: quadros, lista de vídeos ou imagens. */
async function takeFiles(files: File[], at?: Point): Promise<void> {
  const boardFile = files.find((f) => /\.(board|json)$/i.test(f.name));
  if (boardFile) return menu.openFile(boardFile);
  const csv = files.find((f) => /\.csv$/i.test(f.name));
  if (csv) return importCsv(await csv.text());
  const images = files.filter((f) => /^(image|video)\//.test(f.type));
  if (!images.length) return say("O Outthinker abre imagens, GIFs, arquivos .board e o CSV do Google Takeout.");
  await add({ text: "", videos: [], urls: [], images, files: [] }, at);
}
const picker = el("input");
Object.assign(picker, { type: "file", accept: "image/*,video/mp4,video/webm", multiple: true, hidden: true });
picker.addEventListener("change", () => {
  const files = [...(picker.files ?? [])];
  picker.value = "";
  if (files.length) void takeFiles(files, spotFor(CARD_W, 160));
});

const printPicker = el("input");
Object.assign(printPicker, { type: "file", accept: "image/png,image/jpeg,image/webp", multiple: true, hidden: true });
printPicker.addEventListener("change", () => {
  const files = [...(printPicker.files ?? [])];
  printPicker.value = "";
  if (files.length) bring("", files);
});
const fromPrint = () => { if (!watch.open) printPicker.click(); };

// O Android entrega aqui o que chega pelo Compartilhar (ver src-tauri/android/MainActivity.kt): primeiro cada imagem,
// em pedaços de base64, e no fim o texto.
declare global {
  interface Window {
    __shareImage?: (type: string, chunk: string, last: boolean) => boolean;
    __share?: (text: string, failed: number) => boolean;
  }
}
let arriving: Uint8Array[] = [], arrived: File[] = [];

// ---- copiar ----

/** O último item copiado, para colar outro igual. `text` confere se a área de transferência ainda é a mesma. */
let copied: { item: Item; board: string; text: string } | null = null;
window.addEventListener("blur", () => { if (copied && !copied.text) copied = null; }); // imagem: outro app pode ter copiado algo

async function copyItem(o: Item) {
  const text = o.type === "video" ? watchUrl(o.yt) : o.type === "page" ? o.url : o.type === "image" || o.type === "stroke" ? "" : wordsOf(o);
  copied = { item: structuredClone(o), board: store.id, text };
  try {
    if (text) await navigator.clipboard.writeText(text);
    else if (o.type === "image" && !isVideoFile(o.src)) {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": await croppedPng(o) })]);
    }
  } catch { /* o sistema não deixou: colar aqui dentro ainda funciona */ }
  say("Copiado.");
}

/** A imagem como aparece no quadro, com o recorte. */
async function croppedPng(o: Item & { type: "image" }): Promise<Blob> {
  const bitmap = await createImageBitmap(new Blob([(await readMedia(store.id, o.src)) as BlobPart]));
  const c = o.crop ?? { x: 0, y: 0, w: 1, h: 1 }, canvas = document.createElement("canvas");
  canvas.width = Math.max(1, bitmap.width * c.w);
  canvas.height = Math.max(1, bitmap.height * c.h);
  canvas.getContext("2d")!.drawImage(bitmap, -bitmap.width * c.x, -bitmap.height * c.y);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("sem imagem"))), "image/png"));
}

async function pasteCopied() {
  if (!copied) return;
  const { item, board: from } = copied, o = { ...structuredClone(item), id: newId(), addedAt: new Date().toISOString(), placed: true };
  const src = o.type === "image" ? o.src : o.type === "page" ? o.image : undefined;
  if (src && from !== store.id) await boards.saveMedia(store.id, src.replace("media/", ""), await readMedia(from, src));
  Object.assign(o, from === store.id && item.placed ? { x: item.x + 24, y: item.y + 24 } : spotFor(o.w, ui.height(o, o.w)));
  copied.item = structuredClone(o);
  copied.board = store.id;
  store.change((d) => d.items.push(o));
  ui.select("item", o.id);
}

// ---- barra de cima ----

const search = el("input");
Object.assign(search, { id: "search", type: "text", autocomplete: "off", spellcheck: false });
search.addEventListener("input", () => { ui.query = search.value.trim(); refresh(); });
const clearSearch = () => { search.value = ""; ui.query = ""; search.blur(); refresh(); };
const form = el("form", "search", icon("search"), search);
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const found = readText(search.value);
  // Só texto é busca; com link, guarda.
  if (found.videos.length || found.urls.length || found.images.length) { void add(found); clearSearch(); }
  else if (onBoard()) { const first = store.doc.items.find((o) => o.placed && ui.query && wordsOf(o).toLowerCase().includes(ui.query.toLowerCase())); if (first) board.reveal(first); }
  else search.blur();
});
search.addEventListener("keydown", (e) => { if (e.key === "Escape") clearSearch(); });
const addNote = button("", () => ui.addNote(), "add-note");
addNote.append(icon("note"), "Nota");
addNote.title = "Nota nova (N)";
const autoButton = button("", () => ui.toggleAuto(), "auto-button");
autoButton.append(icon("tidy"), "Organizar");
autoButton.title = "Organizar em colunas (O)";
const toggle = el("div", "toggle");
const nameText = el("span", "name");
const boardButton = button("", () => (menu.open ? menu.close() : void menu.show()), "board-name");
boardButton.append(icon("boards"), nameText, icon("down"));
function renderName() {
  nameText.textContent = boardName(store.doc);
  boardButton.title = `Meus quadros. Aberto: ${boardName(store.doc)}`;
  boardButton.setAttribute("aria-label", boardButton.title);
  const title = document.querySelector(".titlebar-title");
  document.title = `${boardName(store.doc)} — Outthinker`;
  if (title) title.textContent = document.title;
}
const top = el("header", "top glass", boardButton, form, autoButton, addNote, toggle);
top.id = "top";

/** No celular: trocar entre a coluna e o quadro livre. */
function renderToggle() {
  toggle.hidden = !ui.compact;
  toggle.replaceChildren(iconButton(ui.free ? "cards" : "fit", ui.free ? "Ver em coluna" : "Ver o quadro livre", () => {
    ui.free = !ui.free;
    ui.selected = null;
    refresh();
    if (ui.free) requestAnimationFrame(() => requestAnimationFrame(board.fit));
  }));
}

// ---- ferramentas ----

const tools = el("nav", "toolbar glass");
tools.setAttribute("aria-label", "Ferramentas");
const zoom = el("div", "zoom glass");
zoom.setAttribute("role", "toolbar");
zoom.setAttribute("aria-label", "Zoom e grade");
const percent = button("100%", () => board.resetZoom(), "percent");
percent.title = "Zoom em 100% (Ctrl+0)";
board.onView = () => { percent.textContent = `${Math.round(store.doc.view.scale * 100)}%`; };
const options = el("div", "options glass");
options.setAttribute("role", "toolbar");
options.addEventListener("pointerdown", (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }); // não tira o cursor do texto

function renderTools() {
  const tool = (t: Tool, i: Parameters<typeof iconButton>[0], tip: string) => iconButton(i, tip, () => ui.setTool(ui.tool === t && t !== "select" ? "select" : t), ui.tool === t ? "active" : "");
  const undo = iconButton("undo", "Desfazer (Ctrl+Z)", store.undo), redo = iconButton("redo", "Refazer (Ctrl+Shift+Z)", store.redo);
  undo.disabled = !store.canUndo();
  redo.disabled = !store.canRedo();
  const image = iconButton("image", "Imagem ou GIF", () => picker.click());
  if (ui.compact && !ui.free) {
    tools.replaceChildren(el("div", "", iconButton("note", "Nota nova", ui.addNote), image, iconButton("plus", "Adicionar", plusMenu, "active plus"), iconButton("draw", "Desenhar", () => sketch.show()), iconButton("tidy", "Organizar em colunas", ui.toggleAuto, store.doc.auto ? "on" : "")));
  } else {
    tools.replaceChildren(
      el("div", "", tool("select", "select", "Selecionar (V)"), tool("move", "move", "Mover o quadro (M)"), tool("text", "text", "Texto (T)"), tool("draw", "draw", "Desenho livre (D)")),
      el("div", "", iconButton("note", "Nota (N)", ui.addNote), iconButton("scan", "Nota a partir de um print (Shift+N)", fromPrint), image, tool("group", "group", "Grupo: arraste no quadro")),
      el("div", "", undo, redo),
      el("div", "", !ui.compact && iconButton("fit", "Ver o quadro inteiro (Shift+1)", board.fit), iconButton("trash", "Lixeira (X)", () => ui.showTrash(!ui.trash), ui.trash ? "on" : "")));
  }
  zoom.replaceChildren(iconButton("zoomOut", "Diminuir o zoom (Ctrl−)", () => board.zoomBy(1 / 1.2)), percent, iconButton("zoomIn", "Aumentar o zoom (Ctrl+)", () => board.zoomBy(1.2)), el("hr"),
    iconButton(settings.grid === "lines" ? "lines" : "dots", "Grade: nenhuma, pontos, linhas (Shift+G)", nextGrid, settings.grid === "none" ? "" : "on"),
    iconButton("magnet", "Ímã de alinhamento (G)", () => flip("snap"), settings.snap ? "on" : ""),
    iconButton("panel", "Painel Para organizar (P)", flipPanel, settings.panel && !ui.trash ? "on" : ""));
  renderOptions();
}

/** Opções do desenho ou do texto que está em uso. */
function renderOptions() {
  const o = editor.item ?? (ui.selected?.kind === "item" ? itemById(ui, ui.selected.id) : undefined), text = o?.type === "text" ? o : null;
  const draw = ui.tool === "draw";
  options.hidden = (!onBoard() && !editor.open) || (!draw && ui.tool !== "text" && !text);
  if (options.hidden) return;
  options.setAttribute("aria-label", draw ? "Opções do desenho" : "Opções do texto");
  options.replaceChildren(...(draw ? drawOptions(renderOptions) : textOptions(text ?? { font: settings.font, color: settings.textColor, wrap: settings.wrap }, setText, editor.pickedColor)));
}
function setText(change: Partial<TextStyle>) {
  if (change.color && editor.pickedColor !== undefined) { editor.tint(change.color); renderOptions(); return; }
  setting({ ...(change.font && { font: change.font }), ...(change.color && { textColor: change.color }), ...(change.wrap !== undefined && { wrap: change.wrap }) });
  const writing = editor.item, id = writing?.id ?? (ui.selected?.kind === "item" ? ui.selected.id : "");
  if (writing) { store.live(() => Object.assign(writing, change)); editor.refresh(); }
  else if (itemById(ui, id)?.type === "text") patch(id, (o) => Object.assign(o, change));
  renderOptions();
}

/** Com a lixeira aberta, o botão do painel volta para a lista. */
const flipPanel = () => { if (!ui.trash) return flip("panel"); setting({ panel: true }); ui.showTrash(false); };
const flip = (key: "snap" | "panel" | "previews" | "gifs" | "wrap" | "toolbar" | "titlebar") => { setting({ [key]: !settings[key] }); refresh(); };
const nextGrid = () => { setting({ grid: GRIDS[(GRIDS.indexOf(settings.grid) + 1) % GRIDS.length] }); refresh(); };

// ---- menus ----

function itemMenu(o: Item): Entry[] {
  const g = groupOf(store.doc, o);
  const head = el("div", "popup-head", mini(ui, o), el("span", "", el("strong", "", titleOf(o)), el("small", "meta", `${metaOf(o)}${g ? ` · em ${g.name || "Sem nome"}` : ""}`)));
  const link = o.type === "page" ? o.url : o.type === "video" ? watchUrl(o.yt) : "";
  return [
    ui.compact ? { head } : { title: metaOf(o) },
    ...(o.type === "video" ? [{ icon: "play", text: "Assistir", run: () => ui.watch(o) } as const] : []),
    ...(link ? [{ icon: "link", text: o.type === "video" ? "Abrir no YouTube" : "Abrir no navegador", run: () => ui.open(link) } as const, { icon: "reload", text: "Atualizar a prévia", run: () => ui.want(o, true) } as const] : []),
    ...(o.type === "text" ? [{ icon: "edit", text: "Editar", run: () => ui.editText(o) } as const] : []),
    ...(o.type === "note" ? [{ icon: "edit", text: "Editar", run: () => { ui.editing = o.id; ui.refresh(); } } as const] : []),
    ...(o.type === "image" && hasText(o.src) ? [{ icon: "scan", text: "Ler o texto da imagem", run: () => void ui.readImage(o.id) } as const] : []),
    ...(o.type === "image" ? [{ icon: "crop", text: "Recortar", run: () => ui.cropImage(o.id) } as const] : []),
    ...(o.type === "image" && o.animated ? [{ icon: o.paused ? "play" : "pause", text: o.paused ? "Tocar GIF" : "Pausar GIF", run: () => ui.toggleGif(o.id) } as const] : []),
    { icon: "copy", text: "Copiar", key: "Ctrl+C", run: () => ui.copy(o) },
    ...(onBoard() && o.placed ? [{ icon: "turn", text: "Girar", key: "R", run: () => { ui.select("item", o.id); ui.turn(15); } } as const] : []),
    ...(o.own && o.placed && (store.doc.auto || g) ? [{ icon: "tidy", text: "Devolver à grade", run: () => ui.regrid([o.id]) } as const] : []),
    ...(ui.compact ? [{ icon: "group", text: "Mudar de grupo", run: () => ui.select("item", o.id) } as const]
      : [{ icon: "front", text: "Trazer para frente", key: "Ctrl+Shift+↑", run: () => ui.stack(o, true) } as const, { icon: "behind", text: "Enviar para trás", key: "Ctrl+Shift+↓", run: () => ui.stack(o, false) } as const]),
    null,
    { icon: "trash", text: "Apagar", key: "Delete", danger: true, run: () => ui.remove("item", o.id) },
  ];
}
function boardEntries(): Entry[] {
  const g = (value: Grid, label: string, i: "group" | "dots" | "lines") => ({ label, icon: i, on: settings.grid === value, run: () => { setting({ grid: value }); refresh(); } });
  return [
    { title: "Grade" },
    { choices: [g("none", "Nenhuma", "group"), g("dots", "Pontos", "dots"), g("lines", "Linhas", "lines")] },
    { choices: [10, 20, 40, 80].map((n) => ({ label: `${n} px`, on: settings.gridSize === n, run: () => { setting({ gridSize: n }); refresh(); } })) },
    null,
    { icon: "magnet", text: "Ímã de alinhamento", key: "G", on: settings.snap, run: () => flip("snap") },
    { icon: "link", text: "Prévia de links", key: "L", on: settings.previews, run: togglePreviews },
    { icon: "play", text: "Animar GIFs", on: settings.gifs, run: () => flip("gifs") },
    { icon: "wrap", text: "Quebra automática", key: "Q", on: settings.wrap, run: () => setText({ wrap: !settings.wrap }) },
    { icon: "tidy", text: "Manter organizado", key: "O", on: !!store.doc.auto, run: ui.toggleAuto },
    { icon: "back", text: "Devolver tudo à grade", off: ![...store.doc.groups, ...store.doc.items].some((n) => n.own), run: () => ui.regrid() },
    null,
    { icon: "panel", text: "Painel Para organizar", key: "P", on: settings.panel && !ui.trash, run: flipPanel },
    { icon: "trash", text: "Lixeira", key: "X", run: () => ui.showTrash(true) },
    { icon: "back", text: "Barra de ferramentas", on: settings.toolbar, run: () => flip("toolbar") },
    { icon: "window", text: "Barra de título", on: settings.titlebar, run: () => flip("titlebar") },
    null,
    { icon: "undo", text: "Desfazer", key: "Ctrl+Z", off: !store.canUndo(), run: store.undo },
    { icon: "redo", text: "Refazer", key: "Ctrl+Shift+Z", off: !store.canRedo(), run: store.redo },
    { icon: "keyboard", text: "Atalhos de teclado", key: "?", run: shortcuts },
    { icon: "reload", text: "Procurar atualizações", run: () => void checkForUpdate(tellUpdate, true) },
  ];
}
function showMenu(at: Point, item: Item | null) {
  popup.show(at, ui.compact, () => {
    const now = item && itemById(ui, item.id);
    if (now && ui.picked.has(now.id)) return [
      { title: `${ui.picked.size} selecionados` },
      { icon: "group", text: "Juntar num grupo", key: "Ctrl+G", run: ui.groupPicked },
      ...(board.byHand().length ? [{ icon: "tidy", text: "Devolver à grade", run: () => ui.regrid(board.byHand()) } as const] : []),
      { icon: "trash", text: "Apagar", key: "Delete", danger: true, run: ui.removePicked },
    ];
    return now ? itemMenu(now) : boardEntries().filter((e) => !ui.compact || !e || !("text" in e) || !/Barra|Painel|Atalhos/.test(e.text));
  });
}
function plusMenu() {
  popup.show({ x: 0, y: 0 }, true, () => [
    { icon: "link", text: "Colar um link", run: () => setTimeout(() => search.focus()) },
    { icon: "text", text: "Escrever um texto", run: () => ui.editText(null) },
    { icon: "note", text: "Nota", run: ui.addNote },
    { icon: "scan", text: "Nota a partir de um print", run: fromPrint },
    { icon: "image", text: "Imagem ou GIF", run: () => picker.click() },
    { icon: "group", text: "Novo grupo", run: () => newShelf(ui) },
    null,
    { icon: "open", text: "Abrir arquivo .board ou CSV", run: menu.pickFile },
    { icon: "saveAs", text: "Salvar uma cópia", run: () => void menu.exportCopy() },
  ]);
}
function togglePreviews() { resized = true; flip("previews"); say(settings.previews ? "Os links mostram imagem e resumo." : "Os links mostram só o título, e o app não busca prévias."); }
const tellUpdate = (text: string, url?: string) => (url ? say(text, "Ver", () => ui.open(url)) : say(text));

// ---- tela ----

let toastTimer = 0;
function say(text: string, action?: string, run?: () => void) {
  toast.replaceChildren(text);
  if (action && run) toast.append(button(action, () => { toast.hidden = true; run(); }));
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 5000);
}

function renderStatus() {
  const g = store.doc.groups.length, saved = store.savedAt?.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  status.textContent = store.problem || [saved && `Salvo às ${saved}`, `${g} ${g === 1 ? "grupo" : "grupos"}`, count(store.doc.items.length)].filter(Boolean).join(" · ");
  status.classList.toggle("error", !!store.problem);
}

let pressing = false, queued = false, waiting = false;

/** Texto em edição (fora da busca): redesenhar agora tiraria o foco e o que está sendo digitado. */
function typing() {
  const a = document.activeElement;
  return !!a?.closest("textarea, input:not([type=checkbox]):not([type=range]):not([type=color]), select") && !a.closest("#top, .editor");
}
function refresh() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    if (pressing || typing()) { waiting = true; return; }
    waiting = false;
    render();
  });
}
const resume = () => setTimeout(() => waiting && refresh(), 30); // depois do clique que está terminando
window.addEventListener("pointerdown", () => (pressing = true), true);
for (const t of ["pointerup", "pointercancel", "dragend", "drop", "contextmenu"]) window.addEventListener(t, () => { pressing = false; resume(); }, true);
window.addEventListener("focusout", resume);

/** Rolagem da lista e da prévia: voltar da prévia cai no mesmo ponto da lista. */
const panelScroll = new Map<string, number>();
let panelShows = "lista";

function render() {
  document.body.classList.toggle("compact", ui.compact);
  document.body.classList.toggle("no-titlebar", !settings.titlebar);
  const free = onBoard();
  document.body.classList.toggle("free", free);
  if (resized || (opened && (store.doc.auto || store.doc.groups.length))) {
    folding = !resized; // só conferindo as alturas: a quantidade de colunas fica como está
    store.live(store.tidy);
    folding = false;
  }
  resized = opened = false;
  ui.hints = new Map(inboxOf(ui).slice(0, 40).flatMap((o) => { const g = suggest(store.doc, o); return g ? [[o.id, g] as const] : []; }));
  renderName();
  autoButton.setAttribute("aria-pressed", String(!!store.doc.auto));
  renderToggle();
  renderTools();
  renderStatus();
  search.placeholder = ui.compact ? "Colar ou procurar" : "Colar qualquer coisa ou procurar";
  search.setAttribute("aria-label", search.placeholder);
  tools.hidden = !settings.toolbar && !ui.compact;
  zoom.hidden = ui.compact;
  board.root.hidden = !free;
  scroll.hidden = free;
  if (free) board.render();
  else {
    const at = scroll.scrollTop, cells = scroll.querySelector(".cells")?.scrollLeft ?? 0;
    scroll.replaceChildren(grid(ui));
    scroll.scrollTop = at;
    scroll.querySelector(".cells")?.scrollTo(cells, 0);
    const area = ui.editing && scroll.querySelector<HTMLTextAreaElement>(`[data-id="${ui.editing}"] textarea`);
    if (area) { area.focus(); area.scrollIntoView({ block: "center" }); }
  }
  // O editor de texto fica no quadro; na coluna do celular, por cima dela.
  const home = free ? board.root : stage;
  if (editor.root.parentElement !== home) home.append(editor.root);
  const more = ui.trash ? trashPanel(ui) : editor.open ? null : details(ui);
  const old = side.querySelector(".panel-body"), showing = ui.trash ? "lixeira" : more ? ui.selected!.id : "lista";
  if (old) panelScroll.set(panelShows, old.scrollTop);
  if (panelShows !== "lista" && panelShows !== showing) panelScroll.delete(panelShows);
  panelShows = showing;
  const sheet = ui.compact && !!more && (ui.trash || !ui.free);
  scrim.hidden = !sheet;
  side.hidden = ui.compact ? !sheet : !settings.panel && !ui.trash;
  side.replaceChildren(...(more ? [more] : ui.compact ? [] : inbox(ui)));
  const body = side.querySelector(".panel-body");
  if (body) body.scrollTop = panelScroll.get(showing) ?? 0;
  watch.render();
  afterRender?.();
  afterRender = null;
}

narrow.addEventListener("change", () => { ui.compact = narrow.matches; refresh(); });

// ---- botão Voltar do Android: fecha o que está por cima antes de sair do app ----

function closeTop(): (() => void) | null {
  const help = document.querySelector<HTMLElement>(".shortcuts");
  if (document.querySelector(".cropper")) return () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  if (help) return () => help.remove();
  if (popup.open) return popup.close;
  if (receive.open) return receive.close;
  if (menu.open) return () => menu.close();
  if (editor.open) return () => editor.close();
  // Pelo estado, e não pela tela: ao vir do menu, a folha só aparece no próximo desenho.
  if (ui.trash) return () => ui.showTrash(false);
  return scrim.hidden ? null : () => ui.deselect();
}
/** Mantém uma entrada no histórico enquanto algo está aberto. O foco e o desenho cuidam da própria entrada. */
function syncBack() {
  if (!ui.compact || watch.open || sketch.open) return;
  const marked = !!history.state?.layer;
  if (closeTop() && !marked) history.pushState({ layer: true }, "");
  else if (!closeTop() && marked) history.back();
}
window.addEventListener("popstate", () => {
  if (!history.state?.layer && ui.compact) closeTop()?.();
  setTimeout(syncBack);
});
// O segundo aviso pega o que abre depois de ler o disco.
window.addEventListener("click", () => { setTimeout(syncBack); setTimeout(syncBack, 400); }, true);
window.addEventListener("contextmenu", () => setTimeout(syncBack), true);

// ---- teclado, colar e arrastar ----

window.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  const stop = (fn: () => void) => { e.preventDefault(); fn(); };
  if (mod && key === "s") return stop(() => void menu.exportCopy());
  if (mod && key === "o") return stop(menu.pickFile);
  if (mod && key === "n") return stop(() => void menu.create());
  const help = document.querySelector<HTMLElement>(".shortcuts");
  if (help) { if (key === "escape" || key === "?") help.remove(); return; }
  if (popup.open) { if (key === "escape") popup.close(); return; }
  if (receive.open) { if (key === "escape") receive.close(); return; }
  if (menu.open) { if (key === "escape") menu.close(); return; }
  if (watch.open) { if (key === "escape" && !typing()) watch.close(); return; }
  if (sketch.open) { if (key === "escape") sketch.close(); return; }
  if ((e.target as Element).closest?.("input:not([type=checkbox]):not([type=range]), textarea, select") || document.querySelector(".cropper")) return;
  const item = ui.selected?.kind === "item" ? itemById(ui, ui.selected.id) : undefined;
  if (mod && key === "z") return stop(e.shiftKey ? store.redo : store.undo);
  if (mod && key === "y") return stop(store.redo);
  if (mod && key === "f") return stop(() => search.focus());
  if (mod && key === "0") return stop(board.resetZoom);
  if (mod && (key === "=" || key === "+")) return stop(() => board.zoomBy(1.2));
  if (mod && key === "-") return stop(() => board.zoomBy(1 / 1.2));
  if (mod && e.shiftKey && key === "arrowup" && item) return stop(() => ui.stack(item, true));
  if (mod && e.shiftKey && key === "arrowdown" && item) return stop(() => ui.stack(item, false));
  if (mod && key === "c" && item && !getSelection()?.toString()) return stop(() => ui.copy(item));
  if (mod && key === "a" && onBoard()) return stop(() => ui.pick([...store.doc.groups, ...store.doc.items].map((n) => n.id)));
  if (mod && key === "g" && ui.picked.size) return stop(ui.groupPicked);
  if (mod || e.altKey) return;
  if (key === "x") return ui.showTrash(!ui.trash);
  if (key === "escape" && ui.trash && ui.tool === "select" && !ui.selected && !ui.picked.size) return ui.showTrash(false);
  if (key === "escape") return ui.tool !== "select" ? ui.setTool("select") : ui.deselect();
  if ((key === "delete" || key === "backspace") && ui.picked.size) return ui.removePicked();
  if ((key === "delete" || key === "backspace") && ui.selected) return ui.remove(ui.selected.kind, ui.selected.id);
  if (key.startsWith("arrow") && item?.placed && (item.own || (!store.doc.auto && (item.type === "stroke" || !groupOf(store.doc, item)))) && onBoard()) {
    const n = e.shiftKey ? settings.gridSize : 2, d = { arrowup: [0, -n], arrowdown: [0, n], arrowleft: [-n, 0], arrowright: [n, 0] }[key];
    if (d) return stop(() => patch(item.id, (o) => { o.x += d[0]; o.y += d[1]; o.own = o.drop = true; }));
  }
  // Sem nada que as setas possam mover, elas movem o quadro. Num controle deslizante, continuam sendo dele.
  if (key.startsWith("arrow") && onBoard() && !(e.target as Element).closest?.("input")) return stop(() => board.arrow(key, e.shiftKey));
  if (e.code === "Digit1" && e.shiftKey) return stop(board.fit);
  if (key === "?") return stop(shortcuts);
  if (key === "p") return flipPanel();
  if (key === "o") return ui.toggleAuto();
  if (key === "l") return togglePreviews();
  if (key === "n") return stop(e.shiftKey ? fromPrint : ui.addNote);
  if (key === "g") return e.shiftKey ? nextGrid() : flip("snap");
  if (key === "q") { const t = item?.type === "text" ? item.wrap : settings.wrap; return setText({ wrap: !t }); }
  if (!onBoard()) return;
  if (key === "r" && (ui.selected || ui.picked.size)) return stop(() => ui.turn(e.shiftKey ? -15 : 15));
  if (ui.tool === "draw") {
    if ("123".includes(key)) { setting({ brush: BRUSHES[Number(key) - 1][0] }); return renderOptions(); }
    if (key === "[" || key === "]") { setting({ size: Math.min(48, Math.max(1, settings.size + (key === "]" ? 1 : -1))) }); return renderOptions(); }
  }
  const tool = ({ v: "select", t: "text", d: "draw" } as Record<string, Tool>)[key];
  if (key === "m") return stop(() => ui.setTool(ui.tool === "move" ? "select" : "move"));
  if (tool) stop(() => ui.setTool(tool));
});

window.addEventListener("paste", (e) => {
  if (watch.open || menu.open || sketch.open || !e.clipboardData) return;
  const field = (e.target as Element).closest?.("input, textarea");
  if (field && field !== search) return;
  const prints = [...e.clipboardData.files].filter(readable);
  if (receive.open) { if (prints.length) { e.preventDefault(); bring("", prints); } return; }
  const text = e.clipboardData.getData("text/plain");
  if (!field && copied && (copied.text ? copied.text === text : !text)) { e.preventDefault(); void pasteCopied(); return; }
  // Um print copiado vem sozinho; uma imagem copiada de um site traz o HTML dela junto.
  if (prints.length && !e.clipboardData.getData("text/html")) { e.preventDefault(); if (field) clearSearch(); bring("", prints); return; }
  const got = readTransfer(e.clipboardData);
  // Na busca, um texto simples é só uma busca.
  if (field && !got.videos.length && !got.urls.length && !got.images.length) return;
  e.preventDefault();
  if (field) clearSearch();
  if (got.files.length) return void takeFiles(got.files);
  void add(got).then((ok) => { if (!ok) say("Não encontrei nada para guardar no que você colou."); });
});

window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dropping"); });
window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
window.addEventListener("dragend", () => document.body.classList.remove("dropping"));
window.addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("dropping");
  const data = e.dataTransfer;
  if (!data || watch.open) return;
  const target = e.target instanceof Element ? e.target : null, p = board.modelAt(board.worldAt(e));
  const at = onBoard() && target?.closest(".board") ? { x: Math.round(p.x - CARD_W / 2), y: Math.round(p.y - 60) } : undefined;
  const prints = [...data.files].filter((f) => readable(f) && (receive.open || screenshot(f)));
  if (prints.length && prints.length === data.files.length) return bring("", prints);
  if (receive.open) return;
  const own = data.getData("text/x-outthinker-item");
  if (own) { if (at) store.change((d) => { const o = d.items.find((i) => i.id === own); if (o) {
    Object.assign(o, at, { placed: true });
    const g = groupOf(d, o);
    if (g && g.folded === undefined) { const { x, y } = landing(d, { ...d, items: d.items.filter((i) => i !== o) }, o, g, ui.height); Object.assign(o, { x, y, in: g.id }); }
    toFront(d.items, o);
  } }); return; }
  const got = readTransfer(data);
  if (got.files.length) return void takeFiles(got.files);
  void add(got, at).then((ok) => { if (!ok) say("Não encontrei nada para guardar no que você soltou."); });
});

// ---- início ----

stage.append(board.root, scroll, top, tools, zoom, options, scrim, side);
app.append(stage, status, watch.root, sketch.root, menu.root, receive.root, popup.root, toast, picker, printPicker);
setupTitlebar(async () => { editor.close(); (document.activeElement as HTMLElement | null)?.blur(); await store.flush(); });
// A letra manuscrita vem antes do primeiro desenho: medir com outra letra daria alturas erradas. O prazo é só para nunca travar a abertura.
const letter = Promise.race([document.fonts.load("18px Excalifont").catch(() => {}), new Promise((done) => setTimeout(done, 2000))]);
await Promise.all([store.load(), loadMeaning("/sentidos.bin"), letter]);
if (store.problem) say(store.problem);
render();
document.fonts.addEventListener("loadingdone", () => { opened = true; refresh(); });
window.__shareImage = (type, chunk, last) => {
  arriving.push(fromBase64(chunk));
  if (last) { arrived.push(new File(arriving as BlobPart[], "compartilhado", { type })); arriving = []; }
  return true;
};
window.__share = (text, failed) => {
  if (watch.open) watch.close();
  if (menu.open) menu.close();
  popup.close();
  const files = arrived, prints = files.filter(readable), found = readText(text);
  [arriving, arrived] = [[], []];
  if (failed) say(failed > 1 ? `Não consegui receber ${failed} imagens.` : "Não consegui receber uma imagem.");
  // GIFs entram direto. Prints e textos passam pela conferência; links seguem como sempre.
  const moving = files.filter((f) => !readable(f));
  if (moving.length) void takeFiles(moving);
  const links = found.videos.length + found.urls.length + found.images.length > 0;
  if (prints.length || (found.text && !links)) { bring(text.trim(), prints); return true; }
  if (!text.trim() && (files.length || failed)) return true;
  void add(found, undefined, true).then((ok) => { if (!ok) say("Não encontrei nada para guardar no que foi compartilhado."); });
  return true;
};
compactSoon(() => store.id);
if (inApp) {
  if (isLinux) relay = await invoke<string | null>("player_origin").catch(() => null);
  const takeFile = async () => {
    const file = await invoke<[string, string] | null>("take_file").catch(() => null);
    if (file) await menu.openBytes(fromBase64(file[1]), file[0]);
  };
  await takeFile();
  void listen("open-file", takeFile);
  void checkForUpdate(tellUpdate);
}
