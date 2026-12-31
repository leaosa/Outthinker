/** "Meus quadros": trocar, criar, renomear, apagar, salvar uma cópia em arquivo e abrir. */
import { boards, type BoardInfo } from "./boards";
import { button, el, iconButton } from "./dom";
import { icon, type IconName } from "./icons";
import { boardName, count, groupColor } from "./model";
import type { Store } from "./store";
import type { Ui } from "./ui";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class BoardMenu {
  readonly root = el("div", "boards");
  private card = el("section", "boards-card glass");
  private file = el("input");
  private store: Store;

  /** `switched` roda depois que outro quadro entra na tela; `renamed`, enquanto o nome é digitado; `other` recebe arquivos que não são quadros. */
  constructor(private ui: Ui, private switched: () => void, private renamed: () => void, private other: (f: File) => void) {
    this.store = ui.store;
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-label", "Meus quadros");
    this.root.append(this.card, this.file);
    this.root.hidden = true;
    this.root.addEventListener("click", (e) => { if (e.target === this.root) this.close(); });
    this.file.type = "file"; // sem filtro: o Android esconderia arquivos que ele não conhece
    this.file.hidden = true;
    this.file.addEventListener("change", () => {
      const f = this.file.files?.[0];
      this.file.value = "";
      if (f) void this.openFile(f);
    });
  }

  get open() { return !this.root.hidden; }
  close() {
    (document.activeElement as HTMLElement | null)?.blur();
    this.root.hidden = true;
  }
  pickFile = () => this.file.click();

  async show() {
    try {
      await this.render();
      const under = document.querySelector(".board-name")!.getBoundingClientRect(); // no celular ele sobe como folha
      Object.assign(this.card.style, { left: `${Math.max(8, under.left)}px`, top: `${under.bottom + 12}px` });
      this.root.hidden = false;
    } catch (e) {
      this.ui.say(`Não consegui listar os quadros. ${errorText(e)}`);
    }
  }

  private async render() {
    await this.store.flush();
    const { id, doc, readable } = this.store;
    const saved = (await boards.list()).boards.filter((b) => b.id !== id);
    const now: BoardInfo = { id, name: doc.name ?? "", items: doc.items.length, colors: doc.groups.slice(0, 3).map((g) => g.color), readable };
    const all = [now, ...saved.sort((a, b) => boardName(a).localeCompare(boardName(b), "pt"))];
    const action = (name: IconName, text: string, key: string, run: () => void) => {
      const b = button("", run, "popup-row");
      b.append(icon(name), el("span", "", text), el("kbd", "", key));
      return b;
    };
    this.card.replaceChildren(
      el("p", "popup-title", "Meus quadros"),
      el("div", "boards-list", ...all.map((b) => this.row(b, b.id === id))), el("hr"),
      action("newBoard", "Novo quadro", "Ctrl+N", () => void this.create()),
      action("open", "Abrir arquivo .board", "Ctrl+O", this.pickFile),
      action("saveAs", "Salvar uma cópia", "Ctrl+Shift+S", () => { this.close(); void this.exportCopy(); }),
      action("trash", "Lixeira deste quadro", "X", () => { this.close(); this.ui.showTrash(true); }),
      el("p", "muted", "O quadro se salva sozinho neste aparelho. A cópia abre no Windows, no Linux e no Android. Soltar um arquivo na janela também abre."));
  }

  private row(b: BoardInfo, current: boolean): HTMLElement {
    const about = !b.readable ? "Não consegui ler este quadro" : current ? "aberto agora" : count(b.items);
    const mini = el("span", "board-mini", ...["amarelo", ...b.colors].slice(b.colors.length ? 1 : 0).map((c) => { const i = el("i"); i.style.background = groupColor({ color: c })[0]; return i; }));
    const trash = iconButton("trash", `Apagar ${boardName(b)}`, () => void this.remove(b));
    if (!current || !b.readable) {
      const pick = button("", () => (current ? this.close() : void this.go(b.id)), "boards-pick");
      pick.append(mini, el("span", "", el("strong", "", boardName(b)), el("small", "", about)));
      return el("div", "boards-row" + (current ? " current" : ""), pick, trash);
    }
    const name = el("input");
    name.value = boardName(b);
    name.maxLength = 60;
    name.title = "Mudar o nome";
    name.setAttribute("aria-label", "Nome deste quadro");
    const before = this.store.mark();
    name.addEventListener("input", () => {
      this.store.live((d) => { d.name = name.value.trim(); });
      this.renamed();
    });
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") name.blur(); });
    name.addEventListener("blur", () => {
      if (!name.value.trim()) name.value = boardName(this.store.doc);
      this.store.commit(before);
    });
    return el("div", "boards-row current", el("div", "boards-pick", mini, el("span", "", name, el("small", "", about))), trash);
  }

  /** Faz algo que troca o quadro e avisa se não deu. */
  private async run(problem: string, fn: () => Promise<void>): Promise<boolean> {
    try {
      await fn();
      return true;
    } catch (e) {
      this.ui.say(`${problem} ${errorText(e)}`);
      return false;
    } finally {
      this.switched();
    }
  }

  private async go(id: string) {
    if (await this.run("Não consegui abrir este quadro.", () => this.store.open(id))) this.close();
  }

  async create() {
    if (!(await this.run("Não consegui criar o quadro.", () => this.store.create({ name: "Novo quadro" })))) return;
    await this.show();
    const name = this.card.querySelector<HTMLInputElement>(".current input");
    name?.focus();
    name?.select();
  }

  private async remove(b: BoardInfo) {
    const current = b.id === this.store.id;
    const ok = await this.run("Não consegui apagar o quadro.", async () => {
      if (current) {
        // Sai dele antes de apagar: uma gravação atrasada o traria de volta.
        const next = (await boards.list()).boards.find((o) => o.id !== b.id && o.readable);
        if (next) await this.store.open(next.id);
        else await this.store.create({});
      }
      await boards.remove(b.id);
    });
    await this.show();
    if (ok) this.ui.say(`"${boardName(b)}" foi apagado.`, "Desfazer", () => void this.restore(b.id, current));
  }

  private async restore(id: string, reopen: boolean) {
    await this.run("Não consegui trazer o quadro de volta.", async () => {
      await boards.restore(id);
      if (reopen) await this.store.open(id);
    });
    if (this.open) await this.show();
  }

  async exportCopy() {
    if (!this.store.readable) return this.ui.say("Este quadro não pôde ser lido, então não há o que copiar.");
    try {
      const name = boardName(this.store.doc).replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/[. ]+$/, "").trim() || "quadro";
      if (await boards.exportFile(`${name}.board`, () => this.store.exportCopy())) this.ui.say("Cópia salva em arquivo.");
    } catch (e) {
      this.ui.say(`Não consegui salvar a cópia. ${errorText(e)}`);
    }
  }

  /** Um arquivo sempre entra como quadro novo: nunca troca nem apaga os que já existem. */
  async openFile(f: File) {
    if (/\.csv$/i.test(f.name) || /^(image|video)\//.test(f.type)) { this.close(); return this.other(f); }
    await this.openBytes(new Uint8Array(await f.arrayBuffer()), f.name);
  }
  async openBytes(bytes: Uint8Array, name: string) {
    if (await this.run("Não consegui abrir o arquivo.", () => this.store.importCopy(bytes, name))) {
      this.close();
      this.ui.say(`"${boardName(this.store.doc)}" aberto e salvo em Meus quadros.`);
    }
  }
}
