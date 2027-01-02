/** Guarda o quadro, avisa a tela das mudanças, desfaz e salva sozinho. */
import { boards } from "./boards";
import { pack, unpack } from "./file";
import { History } from "./history";
import { inspect, nameOf, readMedia, refsOf, type Media } from "./media";
import { emptyDoc, newId, parseDoc, type Doc } from "./model";

const UNDO_LIMIT = 60;

export class Store {
  id = "";
  doc: Doc = emptyDoc();
  savedAt: Date | null = null;
  /** Preenchido quando o arquivo não pôde ser lido ou salvo. */
  problem = "";
  /** Arruma o quadro antes de guardar: ele todo no automático, ou só o interior dos grupos. */
  tidy: (doc: Doc) => void = () => {};
  private readOnly = false;
  /** Só grava se algo mudou: esconder o app antes de o quadro abrir não pode salvar um vazio por cima. */
  private dirty = false;
  private past = new History(UNDO_LIMIT);
  private future = new History(UNDO_LIMIT);
  private timer = 0;
  private writing: Promise<void> = Promise.resolve();

  constructor(private onChange: () => void, private onSaved: () => void) {
    // Fechar ou trocar de app no celular: salva na hora.
    document.addEventListener("visibilitychange", () => document.hidden && void this.flush());
  }

  get readable() { return !this.readOnly; }

  /** Ao abrir o app: o último quadro usado. */
  async load() {
    try {
      const { current, boards: all } = await boards.list();
      const last = all.find((b) => b.id === current) ?? all.find((b) => b.readable) ?? all[0];
      if (!last) { this.id = newId(); return; } // primeira vez
      this.id = last.id;
      this.doc = parseDoc(await boards.load(last.id));
    } catch (e) {
      // Nunca grava por cima de um arquivo que não entendeu.
      this.readOnly = true;
      this.problem = `Não consegui abrir o quadro, e nada será salvo nele. ${e instanceof Error ? e.message : e}`;
    }
  }

  /** Troca de quadro. Se algo falhar, o atual continua na tela. */
  async open(id: string) {
    await this.settle();
    const doc = parseDoc(await boards.load(id));
    this.swap(id, doc);
    await boards.setCurrent(id);
  }

  async create(from: Partial<Doc>, media: Media = new Map()) {
    await this.settle();
    const id = newId(), doc = { ...emptyDoc(), ...from };
    for (const [src, bytes] of media) await boards.saveMedia(id, nameOf(src), bytes);
    await boards.save(id, JSON.stringify(doc));
    await this.settle(); // o que mudou no quadro antigo durante a gravação
    this.swap(id, doc);
    await boards.setCurrent(id);
  }

  /** Abre uma cópia salva em arquivo como um quadro novo. */
  async importCopy(bytes: Uint8Array, fileName: string) {
    const { doc, media } = await unpack(bytes, inspect);
    const used = new Set(refsOf(JSON.stringify(doc)));
    for (const src of media.keys()) if (!used.has(src)) media.delete(src);
    await this.create({ ...doc, name: doc.name || fileName.replace(/(\.quadro)?\.(json|board)$/i, "") }, media);
  }

  /** O quadro inteiro num arquivo só, com as imagens e sem a lixeira: o arquivo pode ir para outra pessoa. */
  async exportCopy(): Promise<Uint8Array> {
    const { trash: _, ...doc } = this.doc, json = JSON.stringify(doc), media: Media = new Map();
    for (const src of refsOf(json)) media.set(src, await readMedia(this.id, src));
    return pack(JSON.parse(json) as Doc, media);
  }

  /** Só sai do quadro atual com tudo gravado. */
  private async settle() {
    await this.flush();
    if (this.dirty && !this.readOnly) await this.flush();
    if (this.dirty && !this.readOnly) throw new Error(this.problem || "O quadro atual ainda não foi salvo.");
  }

  private swap(id: string, doc: Doc) {
    clearTimeout(this.timer);
    Object.assign(this, { id, doc, past: new History(UNDO_LIMIT), future: new History(UNDO_LIMIT), dirty: false, readOnly: false, problem: "", savedAt: null });
  }

  /** Mudança que entra no desfazer e redesenha a tela. */
  change(fn: (doc: Doc) => void) {
    const before = this.mark();
    fn(this.doc);
    this.commit(before);
  }

  /** Mudança sem redesenhar (digitar, arrastar). Use mark() antes e commit() no fim. */
  live(fn: (doc: Doc) => void) {
    fn(this.doc);
    this.schedule();
  }

  /** O quadro num texto, para o desfazer. Sem a vista: mover e dar zoom não entram nele. */
  mark = () => JSON.stringify({ ...this.doc, view: undefined });

  commit(before: string) {
    if (before !== this.mark()) {
      this.tidy(this.doc);
      this.past.push(before);
      this.future = new History(UNDO_LIMIT);
      this.schedule();
    }
    this.onChange();
  }

  undo = () => this.travel(this.past, this.future);
  redo = () => this.travel(this.future, this.past);
  canUndo = () => this.past.size > 0;
  canRedo = () => this.future.size > 0;

  private travel(from: History, to: History) {
    const json = from.pop();
    if (json === undefined) return;
    to.push(this.mark());
    const { view } = this.doc; // desfazer não mexe no zoom
    this.doc = { ...(JSON.parse(json) as Omit<Doc, "view">), view };
    this.schedule();
    this.onChange();
  }

  private schedule() {
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 600);
  }

  /** Uma gravação de cada vez, na ordem. */
  flush() {
    clearTimeout(this.timer);
    if (this.readOnly || !this.dirty) return this.writing;
    this.dirty = false;
    const { id } = this, json = JSON.stringify(this.doc);
    this.writing = this.writing.then(async () => {
      try {
        await boards.save(id, json);
        await boards.setCurrent(this.id);
        this.savedAt = new Date();
        this.problem = "";
      } catch (e) {
        this.dirty = true; // tenta de novo na próxima mudança ou ao sair
        this.problem = `Não consegui salvar: ${e}`;
      }
      this.onSaved();
    });
    return this.writing;
  }
}
