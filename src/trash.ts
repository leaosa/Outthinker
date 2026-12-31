/** A lixeira do quadro, no lugar do painel (no celular, numa folha). Cada linha é o que foi apagado de uma vez. */
import { mini } from "./card";
import { button, el, iconButton } from "./dom";
import { icon } from "./icons";
import { count, dayOf, groupColor, isGroup, kindOf, matches, rootOf, titleOf, wordsOf, type Trashed } from "./model";
import type { Ui } from "./ui";

const PAGE = 40;
let shown = PAGE;

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "";
  return dayOf(iso) === dayOf(new Date().toISOString()) ? `às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : `em ${d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}`;
}

const wordsIn = (t: Trashed) => [...t.groups.map((g) => g.name), ...t.items.map(wordsOf)].join(" ");

function row(ui: Ui, t: Trashed): HTMLElement {
  const root = rootOf(t)!, group = isGroup(root), name = group ? root.name || "Sem nome" : titleOf(root);
  const thumb = group ? el("div", "thumb paper", icon("group")) : mini(ui, root);
  if (group) [thumb.style.background, thumb.style.color] = groupColor(root);
  const about = [group ? `Grupo · ${count(t.items.length)}` : kindOf(root), when(t.at)].filter(Boolean).join(" · ");
  const inside = group ? [...t.groups.filter((g) => g !== root).map((g) => g.name || "Sem nome"), ...t.items.map(titleOf)] : [];
  const back = button("", () => ui.restore(t.id), "put");
  back.append(icon("undo"), "Restaurar");
  back.setAttribute("aria-label", `Restaurar ${name}`);
  return el("div", "waiting", el("div", "gone", thumb, el("span", "cell-text cell", el("span", "cell-text", el("strong", "", name), el("small", "", about)))),
    inside.length > 0 && el("p", "inside", inside.slice(0, 6).join(", ") + (inside.length > 6 ? "…" : "")),
    el("div", "gone-actions", back, iconButton("trash", `Apagar ${name} de vez`, () => ui.purge(t.id), "danger")));
}

export function trashPanel(ui: Ui): HTMLElement {
  const all = ui.store.doc.trash ?? [], list = ui.query ? all.filter((t) => matches(ui.query, wordsIn(t))) : all;
  const body = el("div", "panel-body", ...list.slice(0, shown).map((t) => row(ui, t)));
  if (!list.length) body.append(el("p", "panel-empty", all.length ? "Nada aqui com essa busca." : "A lixeira está vazia. O que você apagar espera aqui."));
  if (list.length > shown) body.append(button(`Mostrar mais ${Math.min(PAGE, list.length - shown)}`, () => { shown += PAGE; ui.refresh(); }, "more"));
  const box = el("section", "details trash-box", el("header", "panel-head trash-head", el("h2", "", "Lixeira"), el("small", "", String(all.length)), iconButton("close", "Fechar a lixeira", () => ui.showTrash(false))),
    body, all.length > 0 && button("Esvaziar lixeira", () => ui.purge(), "empty-trash"), el("p", "panel-foot", "Fica tudo aqui até você esvaziar."));
  box.setAttribute("aria-label", "Lixeira");
  return box;
}

/** Entrada para a lixeira no fim da coluna do celular. */
export function trashLink(ui: Ui): HTMLElement | null {
  const n = ui.store.doc.trash?.length ?? 0;
  if (!n) return null;
  const b = button("", () => ui.showTrash(true), "trash-link");
  b.append(icon("trash"), `Lixeira (${n})`);
  return b;
}
