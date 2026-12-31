/** O quadro em coluna, para o celular: grupos primeiro, depois o que está solto, dia a dia. */
import { card } from "./card";
import { button, el } from "./dom";
import { icon } from "./icons";
import { byGroup, contentsOf, count, dayLabel, dayOf, freeSpot, groupColor, groupTree, GROUP_W, isGroup, matches, newest, newId, nextColor, wordsOf, type Group, type Item } from "./model";
import { inboxCells, inboxOf, placeAllButton } from "./panel";
import { byReading } from "./tidy";
import { trashLink } from "./trash";
import type { Ui } from "./ui";

/** Cartão que abre a prévia ao tocar fora da miniatura, e o menu ao segurar. */
function tapCard(ui: Ui, o: Item): HTMLElement {
  const node = card(ui, o);
  node.dataset.id = o.id;
  node.addEventListener("click", (e) => {
    if ((e.target as Element).closest("button, textarea, input")) return;
    if (o.type === "note") { ui.editing = o.id; ui.refresh(); }
    else if (o.type === "text") ui.editText(o);
    else ui.select("item", o.id);
  });
  node.addEventListener("contextmenu", (e) => { if ((e.target as Element).closest("textarea")) return; e.preventDefault(); ui.menu({ x: e.clientX, y: e.clientY }, o); });
  return node;
}

/** Duas colunas que se encaixam, como os pins do Pinterest. Um item só ocupa a largura toda. */
function pins(ui: Ui, items: Item[]): HTMLElement {
  if (items.length === 1 && items[0].type !== "note") return el("div", "one", tapCard(ui, items[0]));
  const cols = [el("div"), el("div")], tall = [0, 0];
  for (const o of items) {
    const c = tall[1] < tall[0] ? 1 : 0;
    cols[c].append(tapCard(ui, o));
    tall[c] += ui.height(o, 162) + 10;
  }
  return el("div", "pair", ...cols);
}

const PAGE = 30;
let shown = PAGE;
let naming = false;

export function grid(ui: Ui): HTMLElement {
  const { doc } = ui.store;
  const fits = (list: Item[]) => (ui.query ? list.filter((o) => matches(ui.query, wordsOf(o))) : list);
  const members = byGroup(doc), tree = groupTree(doc), grouped = new Set([...members.values()].flat());
  /** Um grupo com os de dentro. Com uma busca, abre mesmo o que está minimizado. */
  const shelf = (g: Group): HTMLElement | null => {
    const items = fits(byReading(members.get(g.id)!)), inner = byReading(tree.get(g.id)!).map(shelf).filter((n) => n !== null);
    if (ui.query && !items.length && !inner.length) return null;
    const open = g.folded === undefined || !!ui.query, all = contentsOf(doc, g).filter((n) => !isGroup(n)).length;
    const fold = button("", () => ui.fold(g.id), "fold");
    fold.append(icon("down"));
    fold.setAttribute("aria-label", `${open ? "Minimizar" : "Abrir"} ${g.name || "grupo"}`);
    fold.setAttribute("aria-expanded", String(open));
    const head = el("header", "", fold, el("h3", "", g.name || "Sem nome"), open && el("small", "", ui.query ? count(items.length) : count(all)));
    if (!open) head.title = `${g.name || "Sem nome"}: ${count(all)}`;
    const s = el("section", "shelf" + (open ? "" : " folded"), head, open && items.length > 0 && pins(ui, items), ...(open ? inner : []));
    [s.style.background, s.style.color] = groupColor(g);
    return s;
  };
  const shelves = tree.get("")!.map(shelf);
  const loose = newest(fits(doc.items.filter((o) => o.placed && !grouped.has(o))));
  const byDay = new Map<string, Item[]>();
  for (const o of loose.slice(0, shown)) {
    const d = dayOf(o.addedAt);
    byDay.set(d, [...(byDay.get(d) ?? []), o]);
  }
  const waiting = inboxOf(ui).length;
  return el("div", "page",
    el("section", "strip", el("header", "", el("h2", "", "Para organizar"), waiting > 0 && el("small", "", String(waiting))),
      waiting ? el("div", "cells", ...inboxCells(ui, 30)) : el("p", "muted", "Em qualquer app, toque em Compartilhar e escolha o Outthinker."), placeAllButton(ui)),
    ...shelves, naming && nameField(ui),
    ...[...byDay].flatMap(([d, items]) => [el("h2", "day", dayLabel(d)), pins(ui, items)]),
    loose.length > shown && button("Mostrar mais", () => { shown += PAGE; ui.refresh(); }, "wide"), trashLink(ui));
}

export function newShelf(ui: Ui) { naming = true; ui.refresh(); }

function nameField(ui: Ui): HTMLElement {
  const name = el("input", "new-group");
  name.placeholder = "Nome do grupo";
  name.setAttribute("aria-label", "Nome do grupo");
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") name.blur(); });
  name.addEventListener("blur", () => {
    if (!naming) return;
    naming = false;
    const text = name.value.trim();
    if (text) ui.store.change((d) => d.groups.push({ id: newId(), name: text, color: nextColor(d), ...freeSpot(d, GROUP_W, 277, { x: 0, y: 0 }, ui.height), w: GROUP_W, h: 277 }));
    else ui.refresh();
  });
  requestAnimationFrame(() => { name.focus(); name.scrollIntoView({ block: "center" }); });
  return name;
}
