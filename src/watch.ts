/** Foco: o vídeo abre grande por cima do quadro, com espaço para anotar, marcar momentos e ver o que está perto. */
import { metaOf, mini } from "./card";
import { button, el } from "./dom";
import { CLOSE_MS, fly, OPEN_MS, still, thumbRect } from "./fly";
import { icon } from "./icons";
import { clock, freeSpot, groupColor, groupOf, newNote, NOTE_COLORS, titleOf, type Item, type Video } from "./model";
import { momentEditor, whyField } from "./panel";
import { Player } from "./player";
import { near } from "./suggest";
import { itemById, type Ui } from "./ui";

const CLEAR = "rgb(247 247 245 / 0%)", FULL = "rgb(247 247 245)";

export class Watch {
  readonly root = el("div", "watch");
  private box = el("div", "player");
  private top = el("div", "watch-top");
  private info = el("div", "watch-info");
  private around = el("div", "near");
  private player: Player;
  private id = "";
  private showing = false;
  /** Muda a cada abrir e fechar: uma animação antiga não mexe na nova. */
  private turn = 0;
  private ghost: HTMLElement | null = null;

  constructor(private ui: Ui, openOutside: (yt: string) => void, relay: () => string | null) {
    this.root.hidden = true;
    this.root.append(this.top, this.box, this.info, this.around);
    this.player = new Player(this.box, openOutside, relay);
    // O botão Voltar do Android passa pelo histórico.
    window.addEventListener("popstate", () => this.shut());
  }

  get open() { return this.showing; }
  private get video(): Video | undefined { const o = itemById(this.ui, this.id); return o?.type === "video" ? o : undefined; }
  private get parts() { return [this.top, this.info, this.around]; }

  show(id: string, at = 0) {
    const v = itemById(this.ui, id);
    if (v?.type !== "video") return;
    const entering = !this.open;
    const from = entering ? thumbRect(id) : null; // antes de cobrir o quadro
    if (entering) history.pushState({ watch: true }, "");
    this.settle();
    this.id = id;
    this.showing = true;
    this.root.hidden = false;
    this.root.scrollTop = 0;
    this.player.play({ id: v.yt, start: Math.floor(at) });
    this.render();
    if (entering && !still()) void this.enter(v.yt, from);
  }

  /** Encerra na hora qualquer animação em curso. */
  private settle() {
    this.turn++;
    this.ghost?.remove();
    this.ghost = null;
    this.root.classList.remove("leaving");
    for (const node of [this.root, this.box, ...this.parts]) for (const a of node.getAnimations()) a.cancel();
  }

  private async enter(yt: string, from: DOMRect | null) {
    const turn = this.turn;
    this.root.animate([{ backgroundColor: CLEAR }, { backgroundColor: FULL }], OPEN_MS);
    for (const p of this.parts) p.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: OPEN_MS, easing: "ease-out" });
    if (!from) {
      this.box.animate([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }], { duration: OPEN_MS, easing: "ease-out" });
      return;
    }
    // O player carrega escondido enquanto a miniatura cresce por cima dele.
    const hide = this.box.animate([{ opacity: 0 }, { opacity: 0 }], { duration: OPEN_MS, fill: "forwards" });
    const { done, ghost } = fly(yt, from, this.box.getBoundingClientRect(), OPEN_MS);
    this.ghost = ghost;
    await done;
    if (turn !== this.turn) return;
    hide.cancel();
    await ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" }).finished.catch(() => {});
    ghost.remove();
  }

  private async leave(yt: string | undefined) {
    const turn = this.turn;
    const to = yt ? thumbRect(this.id) : null;
    const now = this.box.getBoundingClientRect();
    const fill = "forwards" as const;
    this.root.classList.add("leaving"); // o quadro já aceita cliques
    this.root.animate([{ backgroundColor: FULL }, { backgroundColor: CLEAR }], { duration: CLOSE_MS, fill });
    for (const p of this.parts) p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS / 2, fill });
    const box = this.box.animate(yt && to ? [{ opacity: 0 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.94)" }], { duration: CLOSE_MS, fill });
    if (yt && to) {
      const flight = fly(yt, now, to, CLOSE_MS);
      this.ghost = flight.ghost;
      await flight.done;
    } else await box.finished.catch(() => {});
    if (turn !== this.turn) return;
    this.settle();
    this.root.hidden = true;
  }

  close = () => { if (this.open) history.back(); };

  private shut() {
    if (!this.open) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.showing = false;
    this.settle();
    this.player.stop();
    if (still()) this.root.hidden = true;
    else void this.leave(this.video?.yt);
    this.ui.refresh();
  }

  private mark() {
    const t = Math.floor(this.player.time);
    this.ui.store.change(() => {
      const v = this.video;
      if (v && !v.moments.some((m) => m.t === t)) v.moments = [...v.moments, { t, label: "" }].sort((a, b) => a.t - b.t);
    });
    this.render();
    this.info.querySelector<HTMLInputElement>(`input[aria-label="Momento em ${clock(t)}"]`)?.focus();
  }

  /** O que a pessoa está vendo agora vira uma nota ao lado do vídeo. */
  private toCard(v: Video) {
    const m = [...v.moments].reverse().find((o) => o.t <= this.player.time + 1);
    const text = [m?.label || v.why || titleOf(v), `${titleOf(v)}, ${clock(this.player.time)}`].filter((s, i, a) => a.indexOf(s) === i).join("\n");
    this.ui.store.change((d) => {
      const n = newNote({ text, placed: true });
      const from = v.placed ? { x: v.x + v.w + 20, y: v.y } : { x: 0, y: 0 };
      Object.assign(n, freeSpot(d, n.w, this.ui.height(n, n.w), from, this.ui.height));
      d.items.push(n);
    });
    this.ui.say("Virou uma nota no quadro.", "Desfazer", this.ui.store.undo);
  }

  private nearItem(o: Item): HTMLElement {
    const b = button("", () => {
      if (o.type === "video") return this.show(o.id);
      this.close();
      setTimeout(() => this.ui.select("item", o.id), CLOSE_MS);
    }, "near-item");
    if (o.type === "note" || o.type === "text") {
      b.append(el("p", "", titleOf(o)));
      b.classList.add("written");
      if (o.type === "note") b.style.background = NOTE_COLORS[o.color] ?? NOTE_COLORS.amarelo;
    } else b.append(mini(this.ui, o), el("strong", "", titleOf(o)));
    return b;
  }

  /** Redesenha só o que está em volta; o vídeo continua tocando. */
  render() {
    if (!this.open) return;
    const v = this.video;
    if (!v) return this.close();
    const { doc } = this.ui.store, g = groupOf(doc, v), close = near(doc, v);
    const back = button("", this.close, "back");
    back.append(icon("back"), "Voltar ao quadro");
    const tag = g && el("span", "group-tag", g.name || "Sem nome");
    if (g && tag) [tag.style.background, tag.style.color] = groupColor(g);
    this.top.replaceChildren(back, tag ?? "");
    const mark = button("", () => this.mark(), "primary"), turn = button("", () => this.toCard(v), "soft");
    mark.append(icon("flag"), "Marcar este momento");
    turn.append(icon("note"), "Virar cartão");
    this.info.replaceChildren(el("div", "", el("h2", "", titleOf(v)), el("p", "meta", metaOf(v))), whyField(this.ui, v), momentEditor(this.ui, v) ?? "", el("div", "watch-actions", mark, turn));
    this.around.hidden = !close.length;
    this.around.replaceChildren(el("h5", "", "Perto disto no quadro"), el("div", "near-list", ...close.map((o) => this.nearItem(o))));
  }
}
