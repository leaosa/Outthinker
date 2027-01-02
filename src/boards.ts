/** Onde os quadros moram: uma pasta para cada, com `board.json` e as imagens. No navegador de teste, no IndexedDB. */
import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export const inApp = "__TAURI_INTERNALS__" in window;
export const isAndroid = /android/i.test(navigator.userAgent);
export const isLinux = !isAndroid && /linux/i.test(navigator.userAgent);

export interface BoardInfo {
  id: string;
  name: string;
  items: number;
  colors: string[];
  /** Falso quando o arquivo não pôde ser lido. */
  readable: boolean;
}

interface Boards {
  list(): Promise<{ current: string | null; boards: BoardInfo[] }>;
  load(id: string): Promise<string>;
  save(id: string, json: string): Promise<void>;
  setCurrent(id: string): Promise<void>;
  /** Só tira da lista: restore() traz de volta. */
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  saveMedia(id: string, name: string, bytes: Uint8Array): Promise<void>;
  mediaUrl(id: string, name: string): Promise<string>;
  /** Cópias menores das imagens, só para a tela: `<imagem>/<largura>`. Nunca entram no arquivo do quadro. */
  minis(id: string): Promise<string[]>;
  saveMini(id: string, name: string, width: number, bytes: Uint8Array): Promise<void>;
  miniUrl(id: string, name: string, width: number): Promise<string>;
  /** Compacta uma imagem guardada, sem mudar nenhum pixel, começando pelo quadro `first`. Falso quando não falta nenhuma. */
  compactNext(first: string): Promise<boolean>;
  /** Pergunta onde salvar uma cópia. Falso se a pessoa desistir. */
  exportFile(name: string, make: () => Promise<Uint8Array>): Promise<boolean>;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(text: string): Uint8Array {
  const bin = atob(text), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const CHUNK = 3 * 1024 * 1024;

const app: Boards = {
  list: () => invoke("list_boards"),
  load: (id) => invoke("load_board", { id }),
  save: (id, json) => invoke("save_board", { id, json }),
  setCurrent: (id) => invoke("set_current_board", { id }),
  remove: (id) => invoke("remove_board", { id }),
  restore: (id) => invoke("restore_board", { id }),
  saveMedia: (id, name, bytes) => invoke("save_media", { id, name, data: toBase64(bytes) }),
  // convertFileSrc escaparia a barra entre o quadro e o arquivo.
  mediaUrl: async (id, name) => `${convertFileSrc("", "media")}${id}/${name}`,
  minis: (id) => invoke("list_minis", { id }),
  saveMini: (id, name, width, bytes) => invoke("save_mini", { id, name, width, data: toBase64(bytes) }),
  miniUrl: async (id, name, width) => `${convertFileSrc("", "media")}${id}/${name}/${width}`,
  compactNext: (first) => invoke("compact_next", { first }),
  async exportFile(name, make) {
    const bytes = await make();
    if (!(await invoke<boolean>("export_start", { name }))) return false;
    try {
      for (let i = 0; i < bytes.length; i += CHUNK) await invoke("export_chunk", { data: toBase64(bytes.subarray(i, i + CHUNK)) });
      await invoke("export_end", { ok: true });
    } catch (e) {
      await invoke("export_end", { ok: false }).catch(() => {});
      throw e;
    }
    return true;
  },
};

/** Versão para o navegador: serve para desenvolver e testar sem o Tauri. */
function browser(): Boards {
  const open = new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("outthinker", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open;
    return new Promise<T>((resolve, reject) => {
      const r = fn(db.transaction("kv", mode).objectStore("kv"));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  };
  const get = <T>(key: string) => run<T | undefined>("readonly", (s) => s.get(key));
  const put = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));
  const drop = (key: string) => run("readwrite", (s) => s.delete(key));
  const urls = new Map<string, Promise<string>>();
  const blobUrl = (key: string) => {
    if (!urls.has(key)) urls.set(key, get<Blob>(key).then((b) => (b ? URL.createObjectURL(b) : "")));
    return urls.get(key)!;
  };
  return {
    async list() {
      const keys = (await run("readonly", (s) => s.getAllKeys())).map(String).filter((k) => k.startsWith("quadro/"));
      const all = await Promise.all(keys.map(async (k): Promise<BoardInfo> => {
        const id = k.slice(7);
        try {
          const d = JSON.parse((await get<string>(k))!);
          return { id, name: d.name ?? "", items: d.items.length, colors: d.groups.slice(0, 3).map((g: { color: string }) => g.color), readable: true };
        } catch {
          return { id, name: "", items: 0, colors: [], readable: false };
        }
      }));
      return { current: (await get<string>("atual")) ?? null, boards: all };
    },
    async load(id) {
      const json = await get<string>(`quadro/${id}`);
      if (json === undefined) throw new Error("Este quadro não existe mais.");
      return json;
    },
    save: async (id, json) => void (await put(`quadro/${id}`, json)),
    setCurrent: async (id) => void (await put("atual", id)),
    async remove(id) {
      const json = await get<string>(`quadro/${id}`);
      if (json === undefined) return;
      await put(`lixeira/${id}`, json);
      await drop(`quadro/${id}`);
    },
    async restore(id) {
      await put(`quadro/${id}`, await get<string>(`lixeira/${id}`));
      await drop(`lixeira/${id}`);
    },
    saveMedia: async (id, name, bytes) => void (await put(`media/${id}/${name}`, new Blob([bytes as BlobPart], { type: mimeOf(name) }))),
    mediaUrl: (id, name) => blobUrl(`media/${id}/${name}`),
    minis: async (id) => (await run("readonly", (s) => s.getAllKeys())).map(String).filter((k) => k.startsWith(`mini/${id}/`)).map((k) => k.slice(6 + id.length)),
    saveMini: async (id, name, width, bytes) => void (await put(`mini/${id}/${name}/${width}`, new Blob([bytes as BlobPart]))),
    miniUrl: (id, name, width) => blobUrl(`mini/${id}/${name}/${width}`),
    compactNext: async () => false, // só no app, em Rust
    async exportFile(name, make) {
      const url = URL.createObjectURL(new Blob([(await make()) as BlobPart], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    },
  };
}

const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif",
  "image/svg+xml": "svg", "image/bmp": "bmp", "video/mp4": "mp4", "video/webm": "webm",
};
export const extOf = (mime: string): string | undefined => EXT[mime.split(";")[0].trim().toLowerCase()];
export const mimeOf = (name: string) => Object.keys(EXT).find((m) => EXT[m] === name.split(".").pop()) ?? "application/octet-stream";

export const boards: Boards = inApp ? app : browser();
