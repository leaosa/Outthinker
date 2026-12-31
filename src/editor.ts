/** Editor dos cartões de texto: escreve em Markdown de um lado e vê como fica do outro. */
import { textBody } from "./card";
import { button, el } from "./dom";
import { newText, type Text } from "./model";
import { settings } from "./settings";
import { changed, paint, pieces, shift } from "./tint";
import { itemById, type Point, type Ui } from "./ui";

/** Põe marcas em volta da seleção, ou no começo de cada linha. */
const FORMATS: { label: string; tip: string; cls?: string; key?: string; wrap?: [string, string]; line?: string }[] = [
  { label: "T", tip: "Título", cls: "bold", line: "# " },
  { label: "N", tip: "Negrito (Ctrl+B)", cls: "bold", key: "b", wrap: ["**", "**"] },
  { label: "I", tip: "Itálico (Ctrl+I)", cls: "italic", key: "i", wrap: ["*", "*"] },
  { label: "R", tip: "Riscado", cls: "strike", wrap: ["~~", "~~"] },
  { label: "</>", tip: "Código", wrap: ["`", "`"] },
  { label: "Link", tip: "Link (Ctrl+K)", key: "k", wrap: ["[", "](https://)"] },
  { label: "•", tip: "Lista", line: "- " },
  { label: "☑", tip: "Tarefas", line: "- [ ] " },
  { label: "❝", tip: "Citação", line: "> " },
];

export class TextEditor {
  readonly root = el("section", "editor");
  private area = el("textarea");
  private view = el("div", "editor-view");
  private id = "";
  private before = "";
  private picked = "";
  /** A seleção começou, acabou ou passou para um trecho de outra cor. */
  onPick = () => {};

  constructor(private ui: Ui) {
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Escrever texto");
    this.area.setAttribute("aria-label", "Texto em Markdown");
    this.area.placeholder = "# Título\nEscreva aqui.\n- [ ] uma tarefa";
    this.area.spellcheck = false;
    this.view.setAttribute("aria-label", "Como fica");
    const bar = el("div", "editor-bar", ...FORMATS.map((f) => {
      const b = button(f.label, () => this.format(f), f.cls);
      b.title = f.tip;
      b.setAttribute("aria-label", f.tip);
      return b;
    }), button("Pronto", () => this.close(), "primary"));
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Formatar");
    // Clicar na barra não tira o cursor do texto.
    bar.addEventListener("pointerdown", (e) => e.preventDefault());
    this.root.append(bar, el("div", "editor-panes", this.area, this.view));
    this.area.addEventListener("input", () => this.write());
    document.addEventListener("selectionchange", () => this.pick());
    this.area.addEventListener("select", () => this.pick());
    this.area.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.stopPropagation(); this.close(); return; }
      const f = (e.ctrlKey || e.metaKey) && FORMATS.find((o) => o.key === e.key.toLowerCase());
      if (f) { e.preventDefault(); this.format(f); }
      if (e.key === "Enter" && !e.shiftKey) this.continueList(e);
    });
  }

  get open() { return !this.root.hidden; }
  get item(): Text | undefined { const o = itemById(this.ui, this.id); return this.open && o?.type === "text" ? o : undefined; }

  /** A cor do trecho selecionado; vazia se ele tem várias. Sem seleção, `undefined`. */
  get pickedColor(): string | undefined {
    const o = this.item, { selectionStart: a, selectionEnd: b } = this.area;
    if (!o || a === b) return undefined;
    const found = new Set(pieces(o.tints ?? [], a, b).map((p) => p.color ?? o.color));
    return found.size === 1 ? [...found][0] : "";
  }

  /** Muda a cor só do trecho selecionado. A cor do texto todo tira a cor própria dele. */
  tint(color: string) {
    const o = this.item, { selectionStart: a, selectionEnd: b } = this.area;
    if (!o || a === b) return;
    this.ui.store.live(() => this.keep(o, paint(o.tints ?? [], a, b, color === o.color ? undefined : color)));
    this.area.focus();
    this.area.setSelectionRange(a, b);
    this.refresh();
  }

  private keep(o: Text, tints: Text["tints"]) { if (tints?.length) o.tints = tints; else delete o.tints; }

  private pick() {
    const now = String(this.pickedColor);
    if (!this.open || now === this.picked) return;
    this.picked = now;
    this.onPick();
  }

  /** `at` é o ponto do quadro onde nasce um texto novo; `where`, o lugar do editor na tela. */
  show(item: Text | null, at: Point, where: Point) {
    this.close();
    this.before = this.ui.store.mark();
    const o = item ?? newText({ x: Math.round(at.x), y: Math.round(at.y), placed: true, font: settings.font, color: settings.textColor, wrap: settings.wrap });
    if (!item) this.ui.store.live((d) => d.items.push(o));
    this.id = o.id;
    this.root.hidden = false;
    this.area.value = o.md;
    this.write();
    if (!this.ui.compact) Object.assign(this.root.style, { left: `${where.x}px`, top: `${where.y}px` });
    else this.root.removeAttribute("style");
    this.area.focus();
    this.area.setSelectionRange(this.area.value.length, this.area.value.length);
  }

  /** Redesenha a prévia depois de mudar a letra ou a cor. */
  refresh() { const o = this.item; if (o) this.view.replaceChildren(textBody(o)); }

  private write() {
    const o = this.item;
    if (!o) return;
    if (o.md !== this.area.value) this.ui.store.live(() => {
      const { from, to, length } = changed(o.md, this.area.value);
      this.keep(o, shift(o.tints ?? [], from, to, length));
      o.md = this.area.value;
    });
    this.refresh();
  }

  close() {
    if (!this.open) return;
    const id = this.id, empty = !this.area.value.trim();
    this.root.hidden = true;
    this.area.blur();
    if (empty) this.ui.store.live((d) => (d.items = d.items.filter((o) => o.id !== id)));
    this.ui.tool = "select";
    this.ui.selected = empty ? null : { kind: "item", id };
    this.ui.store.commit(this.before);
  }

  /** Cada troca é `[de, até, texto]`, da última para a primeira, para uma não mexer na posição da outra nem nas cores. */
  private replace(edits: [number, number, string][], sel: [number, number]) {
    const { area, item: o } = this;
    if (!o) return;
    area.focus();
    this.ui.store.live(() => {
      for (const [from, to, text] of edits) {
        area.setRangeText(text, from, to, "end");
        this.keep(o, shift(o.tints ?? [], from, to, text.length));
      }
      o.md = area.value;
    });
    area.setSelectionRange(...sel);
    this.refresh();
  }

  private format(f: (typeof FORMATS)[number]) {
    const { value, selectionStart: a, selectionEnd: b } = this.area;
    if (f.wrap) {
      const [open, shut] = f.wrap, mid = value.slice(a, b);
      if (value.slice(a - open.length, a) === open && value.slice(b, b + shut.length) === shut) return this.replace([[b, b + shut.length, ""], [a - open.length, a, ""]], [a - open.length, b - open.length]);
      return this.replace([[b, b, shut], [a, a, open]], [a + open.length, a + open.length + mid.length]);
    }
    const from = value.lastIndexOf("\n", a - 1) + 1, end = value.indexOf("\n", b), to = end < 0 ? value.length : end;
    const mark = f.line!, rows = value.slice(from, to).split("\n"), on = rows.every((r) => r.startsWith(mark));
    let start = from, grown = 0;
    const edits = rows.map((r): [number, number, string] => {
      const old = on ? mark.length : (/^(#{1,6} |> |- \[[ x]\] |- )/.exec(r)?.[0].length ?? 0), edit: [number, number, string] = [start, start + old, on ? "" : mark];
      start += r.length + 1;
      grown += edit[2].length - old;
      return edit;
    });
    this.replace(edits.reverse(), [to + grown, to + grown]);
  }

  /** Enter numa lista continua a lista; num item vazio, sai dela. */
  private continueList(e: KeyboardEvent) {
    const { value, selectionStart: a, selectionEnd: b } = this.area;
    if (a !== b) return;
    const from = value.lastIndexOf("\n", a - 1) + 1, m = value.slice(from, a).match(/^(\s*)(- \[[ xX]\] |[-*+] |> |(\d+)\. )(.*)$/);
    if (!m) return;
    e.preventDefault();
    if (!m[4]) return this.replace([[from, a, ""]], [from, from]);
    const next = `\n${m[1]}${m[3] ? `${Number(m[3]) + 1}. ` : m[2].replace(/\[.\]/, "[ ]")}`;
    this.replace([[a, b, next]], [a + next.length, a + next.length]);
  }
}
