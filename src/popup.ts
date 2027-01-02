/** Menu do botão direito. No celular o mesmo menu sobe como uma folha. */
import { button, el } from "./dom";
import { icon, type IconName } from "./icons";
import type { Point } from "./ui";

export interface Action { icon: IconName; text: string; run: () => void; key?: string; on?: boolean; danger?: boolean; off?: boolean }
export interface Choice { label: string; icon?: IconName; on: boolean; run: () => void }
export type Entry = Action | { choices: Choice[] } | { title: string } | { head: HTMLElement } | null;

export class Popup {
  readonly root = el("div", "popup-back");
  private card = el("div", "popup glass");
  private entries: () => Entry[] = () => [];

  constructor() {
    this.root.hidden = true;
    this.root.append(this.card);
    this.card.setAttribute("role", "menu");
    this.card.tabIndex = -1;
    this.root.addEventListener("pointerdown", (e) => { if (e.target === this.root) this.close(); });
    this.root.addEventListener("contextmenu", (e) => { e.preventDefault(); if (e.target === this.root) this.close(); });
    this.card.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const all = [...this.card.querySelectorAll<HTMLElement>("button:not(:disabled)")], i = all.indexOf(document.activeElement as HTMLElement);
      all[e.key === "ArrowDown" ? (i + 1) % all.length : (Math.max(i, 0) - 1 + all.length) % all.length]?.focus();
    });
  }

  get open() { return !this.root.hidden; }
  close = () => { this.root.hidden = true; };

  /** As opções vêm de uma função para o menu se refazer ao ligar e desligar chaves. */
  show(at: Point, sheet: boolean, entries: () => Entry[]) {
    this.entries = entries;
    this.root.classList.toggle("sheet", sheet);
    this.root.hidden = false;
    this.draw();
    if (sheet) this.card.removeAttribute("style");
    else Object.assign(this.card.style, {
      left: `${Math.max(8, Math.min(at.x, innerWidth - this.card.offsetWidth - 8))}px`,
      top: `${Math.max(8, Math.min(at.y, innerHeight - this.card.offsetHeight - 8))}px`,
    });
    this.card.focus({ preventScroll: true });
  }

  private draw() {
    this.card.replaceChildren(...this.entries().map((e): HTMLElement => {
      if (!e) return el("hr");
      if ("title" in e) return el("p", "popup-title", e.title);
      if ("head" in e) return e.head;
      if ("choices" in e) return el("div", "choices", ...e.choices.map((c) => {
        const b = button("", () => { c.run(); this.draw(); }, c.on ? "on" : "");
        b.setAttribute("aria-pressed", String(c.on));
        b.append(...(c.icon ? [icon(c.icon)] : []), c.label);
        return b;
      }));
      const b = button("", () => {
        if (e.on === undefined) this.close();
        e.run();
        if (e.on !== undefined) this.draw();
      }, "popup-row" + (e.danger ? " danger" : ""));
      b.disabled = !!e.off;
      b.append(icon(e.icon), el("span", "", e.text), e.key ? el("kbd", "", e.key) : "");
      b.setAttribute("role", e.on === undefined ? "menuitem" : "menuitemcheckbox");
      if (e.on !== undefined) { b.setAttribute("aria-checked", String(e.on)); b.append(el("i", "switch" + (e.on ? " on" : ""))); }
      return b;
    }));
  }
}

const KEYS: [string, string][] = [
  ["V", "Selecionar"], ["M", "Mover o quadro (de novo para sair)"], ["T", "Texto"], ["D", "Desenho livre"], ["1 2 3", "Caneta, marcador, marca-texto"], ["[ ]", "Diminuir e aumentar o traço"],
  ["N", "Nota nova"], ["Shift+N", "Nota a partir de um print"], ["Q", "Quebra automática do texto"], ["O", "Organizar"], ["G", "Ímã de alinhamento"], ["Shift+G", "Grade: nenhuma, pontos, linhas"], ["L", "Prévia de links"],
  ["P", "Painel Para organizar"], ["Ctrl+clique", "Selecionar vários (num link do texto, abre)"], ["Ctrl+arrastar no vazio", "Selecionar por área"], ["Ctrl+A", "Selecionar tudo"], ["Ctrl+G", "Juntar os selecionados num grupo"], ["Arrastar a borda", "Mudar o tamanho, sem selecionar antes (Shift estica uma imagem)"], ["Duplo clique", "Editar um texto, abrir um vídeo ou link, minimizar um grupo"], ["Esc", "Fechar ou soltar a seleção"],
  ["Ctrl+Z", "Desfazer"], ["Ctrl+Shift+Z", "Refazer"], ["Ctrl+C", "Copiar o item"], ["Ctrl+V", "Colar no quadro"], ["R", "Girar 15° (Shift+R volta)"], ["Delete", "Mandar para a lixeira (um grupo leva tudo que está nele)"], ["X", "Lixeira"],
  ["Ctrl+Shift+↑ ↓", "Trazer para frente, enviar para trás"], ["← ↑ ↓ →", "Mover o quadro (com um item solto selecionado, move o item)"], ["Espaço + arrastar", "Mover o quadro"], ["Roda do mouse", "Zoom"], ["Ctrl+0", "Zoom em 100%"], ["Shift+1", "Ver o quadro inteiro"],
  ["Ctrl+F", "Procurar no quadro"], ["Ctrl+N", "Novo quadro"], ["Ctrl+O", "Abrir arquivo"], ["Ctrl+Shift+S", "Salvar uma cópia"], ["?", "Esta lista"],
];

export function shortcuts(): void {
  const old = document.querySelector<HTMLElement>(".shortcuts");
  if (old) return old.remove();
  const back = el("div", "shortcuts"), shut = button("", () => back.remove(), "tool-button");
  shut.append(icon("close"));
  shut.setAttribute("aria-label", "Fechar");
  const half = Math.ceil(KEYS.length / 2);
  const column = (list: [string, string][]) => el("dl", "", ...list.map(([k, t]) => el("div", "", el("dt", "", k), el("dd", "", t))));
  const card = el("section", "shortcuts-card", el("header", "", el("h2", "", "Atalhos de teclado"), shut), el("div", "shortcuts-columns", column(KEYS.slice(0, half)), column(KEYS.slice(half))));
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Atalhos de teclado");
  back.append(card);
  back.addEventListener("click", (e) => { if (e.target === back) back.remove(); });
  document.body.append(back);
  shut.focus();
}
