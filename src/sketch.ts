/** Desenho em tela cheia, para o celular. Só entra no quadro ao tocar em Guardar, como um item só. */
import { button, el, iconButton } from "./dom";
import { inkNode, inkPath, svg } from "./ink";
import { newStroke, type Ink } from "./model";
import { drawOptions } from "./options";
import { settings } from "./settings";

export class Sketch {
  readonly root = el("section", "sketch");
  private paper = svg("ink");
  private top = el("header", "sketch-top glass");
  private bottom = el("div", "sketch-options glass");
  private inks: Ink[] = [];
  private undone: Ink[] = [];

  constructor(private keep: (o: ReturnType<typeof newStroke>) => void) {
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Desenhar");
    this.root.append(this.paper, this.top, this.bottom);
    this.paper.addEventListener("pointerdown", (e) => this.draw(e));
    window.addEventListener("popstate", () => { if (this.open) this.shut(); });
  }

  get open() { return !this.root.hidden; }

  show() {
    this.inks = [];
    this.undone = [];
    this.root.hidden = false;
    history.pushState({ sketch: true }, "");
    this.render();
  }
  private shut() { this.root.hidden = true; this.inks = []; }
  close = () => history.back();

  private render() {
    this.paper.replaceChildren(...this.inks.map(inkNode));
    const undo = iconButton("undo", "Desfazer", () => { const i = this.inks.pop(); if (i) this.undone.push(i); this.render(); });
    const redo = iconButton("redo", "Refazer", () => { const i = this.undone.pop(); if (i) this.inks.push(i); this.render(); });
    undo.disabled = !this.inks.length;
    redo.disabled = !this.undone.length;
    const save = button("Guardar", () => { if (this.inks.length) this.keep(newStroke(this.inks)); this.close(); }, "primary");
    save.disabled = !this.inks.length;
    this.top.replaceChildren(button("Cancelar", this.close, "plain"), undo, redo, save);
    this.bottom.replaceChildren(...drawOptions(() => this.render()));
  }

  private draw(e: PointerEvent) {
    if (!e.isPrimary) return;
    e.preventDefault();
    const r = this.root.getBoundingClientRect();
    const at = (ev: PointerEvent) => [+(ev.clientX - r.left).toFixed(1), +(ev.clientY - r.top).toFixed(1), ev.pointerType === "pen" ? +(ev.pressure || 0.5).toFixed(2) : 0.5];
    const ink: Ink = { points: [at(e)], color: settings.ink, size: settings.size, brush: settings.brush }, path = inkNode(ink);
    this.paper.append(path);
    this.paper.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { if (ev.isPrimary) { ink.points.push(at(ev)); path.setAttribute("d", inkPath(ink)); } };
    const end = () => {
      this.paper.removeEventListener("pointermove", move);
      this.paper.removeEventListener("pointerup", end);
      this.paper.removeEventListener("pointercancel", end);
      if (ink.points.length > 1) { this.inks.push(ink); this.undone = []; }
      this.render();
    };
    this.paper.addEventListener("pointermove", move);
    this.paper.addEventListener("pointerup", end);
    this.paper.addEventListener("pointercancel", end);
  }
}
