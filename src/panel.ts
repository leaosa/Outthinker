/** Painel "Para organizar". Ao escolher um vídeo ou página, a prévia toma o lugar da lista. No celular ela sobe como uma folha. */
import { metaOf, mini, picture, playButton } from "./card";
import { button, el, iconButton } from "./dom";
import { icon } from "./icons";
import { clock, groupColor, groupOf, kindOf, matches, newest, pathOf, titleOf, wordsOf, type Item, type Page, type Picture, type Video } from "./model";
import { bindText, itemById, type Ui } from "./ui";

const PAGE = 40;
/** Mais que isso de uma vez deixa o quadro difícil de ler. */
export const ALL_MAX = 100;
let shown = PAGE;

export type Rich = Video | Page | Picture;
const isRich = (o: Item | undefined): o is Rich => o?.type === "video" || o?.type === "page" || o?.type === "image";

export const inboxOf = (ui: Ui) => newest(ui.store.doc.items.filter((o) => !o.placed && (!ui.query || matches(ui.query, wordsOf(o)))));

/** Um item da lista de espera, com a sugestão do app logo embaixo. */
function cell(ui: Ui, o: Item): HTMLElement {
  ui.want(o);
  const hint = ui.hints.get(o.id);
  const info = button("", () => ui.select("item", o.id), "cell" + (ui.selected?.id === o.id ? " active" : ""));
  info.append(mini(ui, o), el("span", "cell-text", el("strong", "", titleOf(o)), el("small", "", hint || !ui.store.doc.groups.length ? metaOf(o) : `${kindOf(o)} · sem grupo claro`)));
  info.title = titleOf(o);
  const put = button("", () => ui.place(o, hint?.id), "put");
  put.append(...(hint ? [icon("spark")] : []), hint ? `Pôr em ${hint.name || "Sem nome"}` : ui.compact ? "Pôr no quadro" : "Soltar no quadro");
  const box = el("div", "waiting", info, put);
  if (!ui.compact) {
    box.draggable = true;
    box.addEventListener("dragstart", (e) => { e.dataTransfer?.setData("text/x-outthinker-item", o.id); e.dataTransfer?.setData("text/plain", titleOf(o)); });
  }
  return box;
}
export const inboxCells = (ui: Ui, limit = shown) => inboxOf(ui).slice(0, limit).map((o) => cell(ui, o));

/** Leva a lista de espera para o quadro, já organizada. */
export function placeAllButton(ui: Ui): HTMLButtonElement | null {
  const total = inboxOf(ui).length;
  if (total < 2) return null;
  const b = button("", ui.placeAll, "place-all");
  b.append(icon("tidy"), total > ALL_MAX ? `Organizar os ${ALL_MAX} mais recentes` : "Organizar todos no quadro");
  return b;
}

export function inbox(ui: Ui): HTMLElement[] {
  const total = inboxOf(ui).length;
  const list = el("div", "panel-body", ...inboxCells(ui));
  if (!total) list.append(el("p", "panel-empty", ui.query ? "Nada aqui com essa busca." : "Tudo no lugar. O que você colar espera aqui."));
  if (total > shown) list.append(button(`Mostrar mais ${Math.min(PAGE, total - shown)}`, () => { shown += PAGE; ui.refresh(); }, "more"));
  return [el("header", "panel-head", el("h2", "", "Para organizar"), el("small", "", String(total))), list, placeAllButton(ui), el("p", "panel-foot", "O app sugere o grupo. Quem decide é você.")].filter((n): n is HTMLElement => !!n);
}

export function whyField(ui: Ui, o: Rich): HTMLElement {
  const area = el("textarea", "hand");
  area.value = o.why;
  area.placeholder = "Escreva para lembrar depois";
  area.setAttribute("aria-label", "Por que guardei isto?");
  area.rows = 3;
  bindText(ui, area, (text) => { const now = itemById(ui, o.id); if (isRich(now)) now.why = text; });
  return el("div", "field", el("h5", "", "Por que guardei isto?"), area);
}

/** Lista editável dos momentos marcados. */
export function momentEditor(ui: Ui, v: Video): HTMLElement | null {
  if (!v.moments.length) return null;
  const now = () => { const o = itemById(ui, v.id); return o?.type === "video" ? o : undefined; };
  return el("div", "field", el("h5", "", "Momentos"), el("div", "moments", ...v.moments.map((m, i) => {
    const name = el("input");
    name.value = m.label;
    name.placeholder = "O que acontece aqui?";
    name.setAttribute("aria-label", `Momento em ${clock(m.t)}`);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") name.blur(); });
    bindText(ui, name, (text) => { const x = now()?.moments[i]; if (x) x.label = text; });
    const go = button("", () => ui.watch(now() ?? v, m.t), "chip");
    go.append(icon("play"), clock(m.t));
    return el("div", "moment", go, name, iconButton("close", "Apagar este momento", () => ui.store.change(() => now()?.moments.splice(i, 1))));
  })));
}

/** Onde o item fica: os grupos como etiquetas, nas cores deles. Um toque move. */
export function places(ui: Ui, o: Item): HTMLElement {
  const current = o.placed ? groupOf(ui.store.doc, o)?.id ?? "solto" : "";
  const plain: [string, string] = ["#efeeeb", "#4a4842"];
  const place = (value: string, text: string, [back, ink]: [string, string]) => {
    const b = button(text, () => {
      if (value === current) return;
      if (value) ui.place(o, value === "solto" ? undefined : value);
      else ui.unplace(o);
    }, "place");
    b.setAttribute("aria-pressed", String(value === current));
    b.style.setProperty("--back", back);
    b.style.setProperty("--ink", ink);
    return b;
  };
  const box = el("div", "places", ...ui.store.doc.groups.map((g) => place(g.id, pathOf(ui.store.doc, g), groupColor(g))), place("solto", "Solto no quadro", plain), place("", "Para organizar", plain));
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Onde fica");
  return el("div", "field", el("h5", "", "Onde fica"), box);
}

export function details(ui: Ui): HTMLElement | null {
  const o = ui.selected?.kind === "item" ? itemById(ui, ui.selected.id) : undefined;
  if (!o) return null;
  if (!isRich(o)) return ui.compact || !o.placed ? simple(ui, o) : null;
  // No computador, escolher algo no quadro não esconde a lista: os detalhes abrem por um botão.
  if (!ui.compact && o.placed && ui.detail !== o.id) return null;
  ui.want(o);
  const main = button("", () => (o.type === "video" ? ui.watch(o) : o.type === "page" ? ui.open(o.url) : ui.cropImage(o.id)), "primary");
  main.append(icon(o.type === "video" ? "play" : o.type === "page" ? "link" : "crop"), o.type === "video" ? "Assistir" : o.type === "page" ? "Abrir no navegador" : "Recortar");
  const trash = iconButton("trash", "Apagar", () => ui.remove("item", o.id), "danger");
  const top = o.type === "video" ? playButton(ui, o) : o.type === "image" ? picture(ui, o) : o.image ? mini(ui, o) : null;
  const heading = el("div", "heading", el("h4", "", titleOf(o)), el("p", "meta", metaOf(o)), o.type === "page" && !!o.desc && el("p", "desc", o.desc));
  const body = el("div", "panel-body", top, heading, whyField(ui, o), o.type === "video" && momentEditor(ui, o), places(ui, o));
  if (ui.compact) return el("section", "details sheet", iconButton("close", "Fechar", () => ui.deselect(), "back"), body, el("div", "actions", trash, main));
  const back = button("", () => { ui.detail = null; if (o.placed) ui.refresh(); else ui.deselect(); }, "back");
  back.append(icon("back"), "Para organizar");
  return el("section", "details", el("header", "panel-head", back, trash), body, el("div", "actions", main));
}

/** Folha de textos, notas e desenhos no celular: só o lugar deles. */
function simple(ui: Ui, o: Item): HTMLElement | null {
  if (ui.editing === o.id || ui.free) return null;
  const main = button("Editar", () => { ui.selected = { kind: "item", id: o.id }; if (o.type === "note") { ui.editing = o.id; ui.refresh(); } else ui.editText(o); }, "primary");
  const shut = iconButton("close", "Fechar", () => ui.deselect(), "back");
  return el("section", `details plain${ui.compact ? " sheet" : ""}`, ui.compact ? shut : el("header", "panel-head", shut),
    el("div", "panel-body", el("div", "heading", el("h4", "", titleOf(o)), el("p", "meta", metaOf(o))), places(ui, o)),
    el("div", "actions", iconButton("trash", "Apagar", () => ui.remove("item", o.id), "danger"), o.type !== "stroke" && main));
}
