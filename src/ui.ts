/** O que todas as telas compartilham: o quadro, o que está selecionado e as ações. */
import { el } from "./dom";
import { newNote, type Group, type Item, type Note, type Video } from "./model";
import type { Store } from "./store";

export type Tool = "select" | "move" | "text" | "draw" | "group";
export interface Point { x: number; y: number }
export type Selected = { kind: "group" | "item"; id: string };

export interface Ui {
  store: Store;
  tool: Tool;
  /** Tela estreita (celular). */
  compact: boolean;
  /** No celular: quadro livre em vez da coluna por grupos. */
  free: boolean;
  query: string;
  selected: Selected | null;
  /** Vários cartões e grupos selecionados com Ctrl. Com menos de dois fica vazio e vale `selected`. */
  picked: Set<string>;
  /** Item do quadro com os detalhes abertos no painel. */
  detail: string | null;
  /** A lixeira está aberta no painel. */
  trash: boolean;
  /** Nota com o texto em edição. */
  editing: string | null;
  /** Item de "Para organizar" → grupo sugerido. Refeito a cada desenho da tela. */
  hints: Map<string, Group>;
  /** Altura real do item numa largura. */
  height(o: Item, w: number): number;
  /** Redesenha assim que for seguro (sem dedo na tela nem texto em edição). */
  refresh(): void;
  select(kind: Selected["kind"], id: string): void;
  deselect(): void;
  /** Troca a seleção por estes. O que está dentro de um grupo selecionado já vai com ele. */
  pick(ids: Iterable<string>): void;
  removePicked(): void;
  /** Junta o que está selecionado num grupo novo. */
  groupPicked(): void;
  setTool(tool: Tool): void;
  addNote(): void;
  /** Texto novo, ou o editor de um que já existe. */
  editText(item: Item | null, at?: Point): void;
  cropImage(id: string): void;
  watch(video: Video, at?: number): void;
  open(url: string): void;
  place(item: Item, groupId?: string): void;
  /** Volta para "Para organizar". */
  unplace(item: Item): void;
  remove(kind: Selected["kind"], id: string): void;
  showTrash(on: boolean): void;
  /** Tira da lixeira e põe de volta no quadro. */
  restore(id: string): void;
  /** Apaga de vez um da lixeira, ou todos. */
  purge(id?: string): void;
  /** Gira o que está selecionado. Sem ângulo, endireita. */
  turn(by?: number): void;
  turnMenu(at: Point): void;
  copy(item: Item): void;
  /** Muda a ordem de empilhar. */
  stack(item: Item, front: boolean): void;
  /** Minimiza ou abre um grupo. */
  fold(id: string): void;
  toggleGif(id: string): void;
  toggleAuto(): void;
  /** Devolve à grade o que foi posto à mão: estes, ou tudo. */
  regrid(ids?: string[]): void;
  /** Leva "Para organizar" para o quadro, já em grupos e colunas. */
  placeAll(): void;
  /** Busca o título e a imagem que ainda faltam. */
  want(item: Item, fresh?: boolean): void;
  /** Lê o texto de uma imagem do quadro (ver receive.ts). */
  readImage(id: string): Promise<void>;
  menu(at: Point, item: Item | null): void;
  say(text: string, action?: string, run?: () => void): void;
}

export const itemById = (ui: Ui, id: string | undefined) => ui.store.doc.items.find((o) => o.id === id);

/** Liga um campo de texto a um valor do quadro: salva enquanto digita e vira um passo só no desfazer. */
export function bindText(ui: Ui, field: HTMLTextAreaElement | HTMLInputElement, write: (text: string) => void) {
  let before = "";
  field.addEventListener("focus", () => (before = ui.store.mark()));
  field.addEventListener("input", () => ui.store.live(() => write(field.value)));
  field.addEventListener("blur", () => {
    if (before) ui.store.commit(before);
    before = "";
  });
}

let beforeNote = "";

/** Cria uma nota já em edição. Se ficar em branco, ela some. */
export function createNote(ui: Ui, at: Point) {
  const n = newNote({ x: Math.round(at.x), y: Math.round(at.y), placed: true });
  beforeNote = ui.store.mark(); // o desfazer tira a nota inteira
  ui.tool = "select";
  ui.selected = { kind: "item", id: n.id };
  ui.editing = n.id;
  ui.store.live((d) => d.items.push(n));
  ui.refresh();
}

/** Campo de texto de uma nota, igual no quadro e no celular. */
export function noteArea(ui: Ui, n: Note): HTMLTextAreaElement {
  const area = el("textarea");
  area.value = n.text;
  area.rows = 1;
  area.placeholder = "Escreva aqui";
  area.setAttribute("aria-label", "Nota");
  const grow = () => { area.style.height = "auto"; area.style.height = `${area.scrollHeight}px`; };
  requestAnimationFrame(grow);
  let before = "";
  area.addEventListener("focus", () => { before = beforeNote || ui.store.mark(); beforeNote = ""; });
  area.addEventListener("input", () => { grow(); ui.store.live(() => { const o = itemById(ui, n.id); if (o?.type === "note") o.text = area.value; }); });
  area.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); area.blur(); } });
  area.addEventListener("blur", () => {
    if (ui.editing === n.id) {
      ui.editing = null;
      if (ui.compact && !ui.free) ui.selected = null; // senão a folha de detalhes abriria sozinha
    }
    if (!area.value.trim()) ui.store.live((d) => (d.items = d.items.filter((o) => o.id !== n.id)));
    if (before) ui.store.commit(before);
    before = "";
  });
  return area;
}
