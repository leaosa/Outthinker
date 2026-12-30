/** O que chega pelo Compartilhar e o texto lido dos prints: a pessoa confere antes de guardar. */
import { button, el, iconButton } from "./dom";
import { icon } from "./icons";
import { saveMedia } from "./media";
import { groupColor, newPicture, newText, placeInGroup, type Group, type Item } from "./model";
import type { Block } from "./ocr/blocks";
import { readPrint } from "./ocr/read";
import type { Popup } from "./popup";
import { settings } from "./settings";
import { suggest } from "./suggest";
import type { Ui } from "./ui";

interface Print { file: Blob; url: string; w: number; h: number; state: "reading" | "done" | "failed"; problem?: string }
/** Uma nota que pode ser guardada. `home` só existe depois que a pessoa escolhe o grupo. */
interface Part { text: string; on: boolean; home?: string | null; print?: Print; box?: Block }

/** O que dá para ler. GIFs e vídeos ficam como estão. */
export const readable = (f: Blob) => /^image\/(png|jpe?g|webp|avif)$/.test(f.type);
export const hasText = (src: string) => /\.(png|jpe?g|webp|avif)$/i.test(src);
/** Pelo nome, é um print? Uma foto solta no quadro continua entrando direto. */
export const screenshot = (f: File) => /screen|captura|\bprint|tela|whatsapp image/i.test(f.name);

/** A primeira linha curta vira título. */
export function toNote(text: string): Item {
  const [first, ...rest] = text.trim().split("\n"), more = rest.join("\n").trim();
  return newText({ md: more && first.length <= 60 && !/^(#|[-*+] |\d+[.)] )/.test(first) ? `**${first.trim()}**\n\n${more}` : text.trim(), wrap: true, font: settings.font });
}

export class Receive {
  readonly root = el("div", "receive");
  private card = el("section", "receive-card");
  private parts: Part[] = [];
  private prints: Print[] = [];
  private keep = false;
  /** O grupo da imagem do quadro que está sendo lida. */
  private from: Group | null = null;
  private onBoard = false;
  private round = 0;
  private saving = false;

  constructor(private ui: Ui, private popup: Popup, private done: (items: Item[]) => void) {
    this.root.hidden = true;
    this.root.append(this.card);
    this.card.setAttribute("role", "dialog");
    this.card.tabIndex = -1;
    this.root.addEventListener("click", (e) => { if (e.target === this.root) this.close(); });
  }

  get open() { return !this.root.hidden; }
  close = () => {
    this.round++;
    if (this.card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    for (const p of this.prints) URL.revokeObjectURL(p.url);
    this.prints = [];
    this.parts = [];
    this.root.hidden = true;
  };

  /** Texto e prints que chegaram. Se a janela já está aberta, entram junto com o que está nela. */
  take(text: string, files: Blob[]) {
    if (!this.open || this.onBoard || this.saving) this.begin(null, false);
    if (text) this.parts.push({ text, on: true });
    void this.add(files);
  }
  /** Lê uma imagem que já está no quadro. */
  read(file: Blob, home: Group | null) {
    this.begin(home, true);
    void this.add([file]);
  }

  private begin(from: Group | null, onBoard: boolean) {
    this.close();
    Object.assign(this, { from, onBoard, keep: false, saving: false });
    this.root.hidden = false;
  }

  private async add(files: Blob[]) {
    const round = this.round, fresh = files.map((file): Print => ({ file, url: URL.createObjectURL(file), w: 3, h: 4, state: "reading" }));
    this.prints.push(...fresh);
    this.draw();
    this.card.focus({ preventScroll: true });
    // Um por vez: a leitura já usa o processador inteiro.
    for (const p of fresh) {
      try {
        const blocks = await readPrint(p.file);
        if (round !== this.round) return;
        this.parts.push(...blocks.map((b): Part => ({ text: b.text, on: b.on, print: p, box: b })));
        // Nada parece uma nota, mas há texto: melhor mostrar tudo do que nada.
        if (blocks.length && !blocks.some((b) => b.on)) for (const x of this.parts) if (x.print === p) x.on = true;
        p.state = "done";
      } catch (e) {
        if (round !== this.round) return;
        p.state = "failed";
        p.problem = e instanceof Error ? e.message : String(e);
      }
      this.draw();
    }
  }

  private home(p: Part): Group | null {
    const { doc } = this.ui.store;
    if (p.home !== undefined) return doc.groups.find((g) => g.id === p.home) ?? null;
    return suggest(doc, toNote(p.text)) ?? this.from;
  }

  private draw() {
    const typing = document.activeElement instanceof HTMLTextAreaElement && this.card.contains(document.activeElement) ? document.activeElement : null;
    const at = typing && { index: [...this.card.querySelectorAll("textarea")].indexOf(typing), start: typing.selectionStart, end: typing.selectionEnd };
    const scroll = [".found", ".shots"].map((c) => [c, this.card.querySelector(c)?.scrollTop ?? 0, this.card.querySelector(c)?.scrollLeft ?? 0] as const);
    const { prints } = this, many = prints.length > 1, busy = prints.some((p) => p.state === "reading");
    const title = !prints.length ? "Guardar no Outthinker" : many ? "Texto dos prints" : "Texto do print";
    this.card.setAttribute("aria-label", title);
    this.card.className = "receive-card" + (prints.length ? "" : " small");

    const on = this.parts.filter((p) => p.on);
    const found = el("div", "found", ...on.map((p) => this.note(p)));
    found.setAttribute("aria-live", "polite");
    if (busy) found.append(el("p", "wait", many ? "Lendo os prints…" : "Lendo o print…"), el("i", "bone"), el("i", "bone short"));
    else if (!on.length) {
      const problem = prints.find((p) => p.problem)?.problem;
      found.append(el("p", "wait", this.parts.length ? "Toque nos trechos do print que você quer guardar." : problem ?? "Não encontrei texto nesta imagem."));
    }
    const side = el("div", "receive-side", found);
    if (prints.length && !this.onBoard && this.parts.length) side.append(this.keepSwitch(many));

    const go = button("", () => void this.finish(true), "primary"), n = on.filter((p) => p.text.trim()).length;
    go.append(icon("check"), n > 1 ? `Guardar ${n} notas` : "Guardar nota");
    go.disabled = busy || !n || this.saving;
    const plain = prints.length && !this.onBoard ? button(many ? "Só as imagens" : "Só a imagem", () => void this.finish(false), "plain") : null;
    if (plain) plain.disabled = this.saving;

    this.card.replaceChildren(
      el("header", "receive-head", el("h2", "", title), iconButton("close", "Fechar", this.close)),
      el("div", "receive-body" + (prints.length ? "" : " only"), prints.length > 0 && el("div", "shots", ...prints.map((p) => this.shot(p))), side),
      el("div", "receive-actions", plain, go),
      ...(prints.length ? [el("p", "receive-foot", "Lido neste aparelho, em português e inglês. Funciona sem internet.")] : []));
    for (const [c, top, left] of scroll) this.card.querySelector(c)?.scrollTo(left, top);
    if (at) {
      const area = this.card.querySelectorAll("textarea")[at.index];
      area?.focus({ preventScroll: true });
      area?.setSelectionRange(at.start, at.end);
    }
  }

  /** O print, com os trechos por cima: um toque tira ou põe. */
  private shot(p: Print): HTMLElement {
    const img = el("img");
    img.alt = "Print recebido";
    const box = el("div", "shot" + (p.state === "reading" ? " busy" : ""), img);
    box.style.setProperty("--ratio", String(p.w / p.h));
    img.onload = () => { p.w = img.naturalWidth || p.w; p.h = img.naturalHeight || p.h; box.style.setProperty("--ratio", String(p.w / p.h)); };
    img.src = p.url;
    for (const x of this.parts) if (x.print === p && x.box) {
      const { box: b } = x, z = button("", () => { x.on = !x.on; this.draw(); }, "zone" + (x.on ? " on" : ""));
      Object.assign(z.style, { left: `calc(${b.x * 100}% - 6px)`, top: `calc(${b.y * 100}% - 5px)`, width: `calc(${b.w * 100}% + 12px)`, height: `calc(${b.h * 100}% + 10px)` });
      z.title = x.on ? "Tirar este trecho" : "Usar este trecho";
      z.setAttribute("aria-pressed", String(x.on));
      z.setAttribute("aria-label", `${z.title}: ${b.text.split("\n")[0]}`);
      box.append(z);
    }
    return box;
  }

  private note(p: Part): HTMLElement {
    const area = el("textarea");
    area.value = p.text;
    area.rows = 1;
    area.setAttribute("aria-label", "Texto da nota");
    const grow = () => { area.style.height = "auto"; area.style.height = `${area.scrollHeight}px`; };
    requestAnimationFrame(grow);
    const tag = button("", () => {
      const r = tag.getBoundingClientRect(), now = this.home(p);
      const pick = (id: string | null) => () => { p.home = id; this.draw(); };
      this.popup.show({ x: r.left, y: r.bottom + 6 }, this.ui.compact, () => [{ title: "Onde guardar" },
        ...this.ui.store.doc.groups.map((g) => ({ icon: g.id === now?.id ? "check" : "group", text: g.name || "Sem nome", run: pick(g.id) }) as const),
        { icon: now ? "panel" : "check", text: "Para organizar", run: pick(null) }]);
    }, "tag");
    const label = () => {
      const g = this.home(p);
      tag.replaceChildren(...(g && p.home === undefined ? [icon("spark")] : []), el("span", "", g ? g.name || "Sem nome" : "Para organizar"), icon("down"));
      [tag.style.background, tag.style.color] = g ? groupColor(g) : ["", ""];
      tag.setAttribute("aria-label", `Onde guardar: ${g ? g.name || "Sem nome" : "Para organizar"}`);
    };
    label();
    area.addEventListener("input", () => { p.text = area.value; grow(); });
    area.addEventListener("change", label);
    const drop = this.parts.length > 1 || p.print ? iconButton("close", "Tirar esta nota", () => { p.on = false; if (!p.print) this.parts = this.parts.filter((o) => o !== p); this.draw(); }) : null;
    return el("article", "found-note", area, el("div", "found-foot", tag, drop));
  }

  private keepSwitch(many: boolean): HTMLElement {
    const b = button("", () => { this.keep = !this.keep; this.draw(); }, "keep");
    b.setAttribute("role", "switch");
    b.setAttribute("aria-checked", String(this.keep));
    b.append(el("span", "", many ? "Guardar também os prints" : "Guardar também o print"), el("i", "switch" + (this.keep ? " on" : "")));
    return b;
  }

  /** Guarda as notas escolhidas, os prints, ou os dois, num passo só do desfazer. */
  private async finish(notes: boolean) {
    if (this.saving) return;
    this.saving = true;
    const { round, prints } = this, board = this.ui.store.id;
    // Quem escolheu só a imagem não perde um texto que veio junto pelo Compartilhar.
    const live = this.parts.filter((p) => p.on && p.text.trim() && (notes || !p.print));
    const plan: [Item, string | undefined][] = live.map((p) => [toNote(p.text), this.home(p)?.id]);
    try {
      if (!this.onBoard && (this.keep || !notes)) for (const p of prints) {
        const m = await saveMedia(board, new Uint8Array(await p.file.arrayBuffer()), p.file.type);
        const near = this.parts.find((x) => x.on && x.print === p);
        plan.push([newPicture(m.src, m.nw, m.nh, { tint: m.tint }), near && this.home(near)?.id]);
      }
    } catch (e) {
      if (round !== this.round) return;
      this.saving = false;
      this.draw();
      return this.ui.say(`Não consegui guardar o print. ${e instanceof Error ? e.message : e}`);
    }
    if (round !== this.round || board !== this.ui.store.id) return;
    this.close();
    this.ui.store.change((d) => {
      for (const [o, id] of plan) {
        d.items.push(o);
        const g = id && d.groups.find((x) => x.id === id);
        if (g) placeInGroup(d, o, g);
      }
    });
    this.done(plan.map(([o]) => o));
  }
}
