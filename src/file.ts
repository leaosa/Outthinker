/**
 * O arquivo `.board`: um zip com `board.json` e as imagens em `media/`. É igual em todos os sistemas.
 *
 * Também abre os quadros do Outboard Outthink (`.board`) e do Distraction Free Tube (`.quadro.json`).
 * Abrir nunca muda o arquivo original: o que entra no app é sempre um quadro novo.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { checkDoc, emptyDoc, FORMAT, newId, newNote, newPage, newPicture, newStroke, newText, newVideo, type Brush, type Crop, type Doc, type Font, type Item } from "./model";
import { mimeOf, type Media } from "./media";
import { findVideo } from "./youtube";

const NOT_BOARD = "Este arquivo não é um quadro.";

export function pack(doc: Doc, media: Media): Uint8Array {
  const files: Zippable = {
    // Primeiro, sem compressão: dá para reconhecer o arquivo só pelo começo.
    mimetype: [strToU8("application/x-outthinker-board"), { level: 0 }],
    "board.json": [strToU8(JSON.stringify(doc)), { level: 9 }],
  };
  // Imagens já são comprimidas.
  for (const [src, bytes] of media) files[src] = [bytes, { level: 0 }];
  return zipSync(files);
}

type Measure = (bytes: Uint8Array, mime: string) => Promise<{ nw: number; nh: number; tint: string; animated: boolean }>;

export async function unpack(bytes: Uint8Array, measure: Measure): Promise<{ doc: Doc; media: Media }> {
  const media: Media = new Map();
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    const old = json(bytes);
    return { doc: old?.format === "distraction-free-tube" ? fromTube(old) : checkDoc(old), media };
  }
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new Error(NOT_BOARD); }
  if (!files["board.json"]) throw new Error(NOT_BOARD);
  for (const [name, data] of Object.entries(files)) if (/^media\/[0-9A-Za-z]+\.[a-z0-9]+$/.test(name)) media.set(name, data);
  const raw = json(files["board.json"]);
  if (raw?.format === FORMAT) return { doc: checkDoc(raw), media };
  if (raw?.format === "outboard-outthink") return { doc: await fromOutboard(raw, media, measure), media };
  throw new Error(NOT_BOARD);
}

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function json(bytes: Uint8Array): Raw | null {
  try { return JSON.parse(strFromU8(bytes)); } catch { throw new Error(NOT_BOARD); }
}
const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? v : or);
const str = (v: unknown, or = "") => (typeof v === "string" ? v : or);
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((o) => o && typeof o === "object") : []);
const date = (v: unknown) => (Number.isNaN(Date.parse(str(v))) ? new Date().toISOString() : str(v));

export function fromTube(d: Raw): Doc {
  if (num(d.formatVersion, 1) > 1) throw new Error("Este quadro é de uma versão mais nova do Distraction Free Tube.");
  const at = (o: Raw) => ({ id: str(o.id) || newId(), x: num(o.x), y: num(o.y), w: num(o.w, 280) });
  const items: Item[] = [
    ...list(d.videos).filter((v) => /^[\w-]{11}$/.test(str(v.yt))).map((v) => newVideo(v.yt, {
      ...at(v), title: str(v.title), channel: str(v.channel), why: str(v.note), addedAt: date(v.addedAt), placed: v.placed === true,
      moments: list(v.moments).map((m) => ({ t: num(m.t), label: str(m.label) })),
    })),
    ...list(d.notes).map((n) => newNote({ ...at(n), text: str(n.text), color: str(n.color, "amarelo"), addedAt: date(n.createdAt), placed: true })),
    ...list(d.strokes).filter((s) => Array.isArray(s.points) && s.points.length > 1)
      .map((s) => newStroke([{ points: s.points.map(([x, y, p]: number[]) => [x + num(s.x), y + num(s.y), p ?? 0.5]), color: str(s.color, "#1e1e1e"), size: num(s.size, 6), brush: "caneta" }])),
  ];
  return {
    ...emptyDoc(), name: str(d.name) || undefined, ...(d.auto === true && { auto: true }),
    ...(d.view && { view: { x: num(d.view.x), y: num(d.view.y), scale: num(d.view.scale, 1) } }),
    groups: list(d.groups).map((g) => ({ ...at(g), name: str(g.name), color: str(g.color, "cinza"), h: num(g.h, 300) })), items,
  };
}

/** Largura dos cartões do Outboard. */
const OLD_W = 280;
const FONTS = ["hand", "normal", "code"], BRUSHES = ["caneta", "marcador", "marca-texto"];

export async function fromOutboard(d: Raw, media: Media, measure: Measure): Promise<Doc> {
  if (num(d.formatVersion, 1) > 1) throw new Error("Este quadro é de uma versão mais nova do Outboard Outthink.");
  const items: Item[] = [];
  const font = (v: unknown) => (FONTS.includes(str(v)) ? v : "hand") as Font;
  const picture = async (src: string, extra: { crop?: Crop }) => {
    const bytes = media.get(src);
    const info = bytes && (await measure(bytes, mimeOf(src)).catch(() => null));
    if (!info) return null;
    const { nw, nh, tint, animated } = info;
    return newPicture(src, nw, nh, { tint, ...(animated && { animated }), ...extra });
  };
  for (const it of list(d.items)) {
    const scale = Math.abs(num(it.scaleX, 1)) || 1, rot = Math.round(num(it.rotation));
    const pose = { x: Math.round(num(it.x)), y: Math.round(num(it.y)), placed: true, ...(rot && { rot }) };
    if (it.type === "text" && str(it.markdown)) {
      const wrap = num(it.wrapWidth) > 0, size = Math.round(num(it.fontSize, 24) * scale);
      items.push(newText({ ...pose, md: it.markdown, font: font(it.font), color: str(it.color, "#1e1e1e"), size, wrap, w: Math.round((wrap ? it.wrapWidth : 300) * scale) + 28 }));
    } else if (it.type === "stroke" && Array.isArray(it.points)) {
      const pts: number[][] = [];
      for (let i = 0; i + 1 < it.points.length; i += 2) pts.push([num(it.points[i]) * scale + pose.x, num(it.points[i + 1]) * Math.abs(num(it.scaleY, 1)) + pose.y, 0.5]);
      if (pts.length > 1) items.push({ ...newStroke([{ points: pts, color: str(it.color, "#1e1e1e"), size: Math.min(48, num(it.size, 6) * scale), brush: (BRUSHES.includes(str(it.brush)) ? it.brush : "caneta") as Brush }]), ...(rot && { rot }) });
    } else if (it.type === "card" && it.content) {
      // Um cartão antigo podia juntar texto, links e imagens: cada coisa vira um item, um embaixo do outro.
      const c = it.content as Raw, text = str(c.text), parts: Item[] = [];
      for (const url of (Array.isArray(c.urls) ? c.urls : []).filter((u: unknown) => /^https?:/i.test(str(u)))) {
        const p = list(c.previews).find((o) => o.url === url), v = findVideo(url);
        if (v) parts.push(newVideo(v.id, { title: str(p?.title), channel: str(p?.description), moments: v.start ? [{ t: v.start, label: "" }] : [] }));
        else parts.push(newPage(url, { title: str(p?.title), desc: str(p?.description), ...(p?.site && { site: str(p.site) }), ...(media.has(str(p?.image)) && { image: p!.image }) }));
      }
      for (const img of list(c.images)) {
        const p = await picture(str(img.src), img.crop ? { crop: img.crop } : {});
        if (p) parts.push(p);
      }
      const only = parts[0];
      if (text && parts.length === 1 && text.length < 200 && "why" in only) only.why = text;
      else if (text) parts.push(newText({ md: text, font: font(c.font) }));
      let y = pose.y;
      for (const p of parts) {
        items.push(Object.assign(p, { ...pose, y, w: Math.round(OLD_W * scale) }));
        y += 260;
      }
    }
  }
  return { ...emptyDoc(), ...(d.view && { view: { x: num(d.view.x), y: num(d.view.y), scale: num(d.view.scale, 1) } }), ...(d.auto === true && { auto: true }), items };
}
