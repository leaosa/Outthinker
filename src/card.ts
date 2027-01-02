/** O desenho de cada tipo de item. É o mesmo no quadro, na coluna do celular e nas medidas. */
import { button, el } from "./dom";
import { icon } from "./icons";
import { strokeNode } from "./ink";
import { lazyImage, whenNear } from "./lazy";
import { sharpImage } from "./sharp";
import { markdown, toggleTask } from "./md";
import { isVideoFile, mediaUrl } from "./media";
import { clock, kindOf, NOTE_COLORS, strokeHeight, titleOf, type Item, type Page, type Picture, type Text, type Video } from "./model";
import { settings } from "./settings";
import { noteArea, type Ui } from "./ui";
import { thumbUrl } from "./youtube";

export const FONTS = {
  hand: "var(--hand)",
  normal: "inherit",
  code: "ui-monospace, 'Cascadia Code', Consolas, 'DejaVu Sans Mono', monospace",
};

export const videoThumb = (v: Pick<Video, "yt">) => el("div", "thumb", lazyImage(() => thumbUrl(v.yt)));

/** A imagem recortada, no tamanho certo antes mesmo de carregar. */
export function picture(ui: Ui, o: Picture, controls = true): HTMLElement {
  const c = o.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const box = el("div", "picture");
  box.style.aspectRatio = `${o.nw * c.w} / ${o.nh * c.h}`;
  box.style.background = o.tint;
  box.style.setProperty("--a", String((o.nw * c.w) / (o.nh * c.h || 1)));
  /** A imagem inteira. Numa caixa de outra proporção, cobre a caixa sem deformar (ver .free no CSS). */
  const whole = el("div", "whole");
  box.append(whole);
  const fit = (node: HTMLElement) => Object.assign(node.style, { left: `${(-c.x / c.w) * 100}%`, top: `${(-c.y / c.h) * 100}%`, width: `${100 / c.w}%`, height: `${100 / c.h}%` });
  const playing = !!o.animated && settings.gifs && !o.paused && controls;
  const board = ui.store.id;

  if (isVideoFile(o.src)) {
    const v = el("video");
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: "metadata" });
    fit(v);
    let on = false;
    // Fora da tela, o vídeo para de gastar bateria.
    whenNear(v, (near) => {
      if (near && !on) { on = true; void videoUrl(board, o.src).then((u) => { v.src = u; if (playing) void v.play().catch(() => {}); }); }
      else if (near && playing) void v.play().catch(() => {});
      else v.pause();
    });
    whole.append(v);
  } else {
    // Uma imagem com movimento precisa do arquivo inteiro; as outras vêm no tamanho em que aparecem.
    const alt = o.why || kindOf(o), img = o.animated ? lazyImage(() => mediaUrl(board, o.src), alt) : sharpImage(board, o.src, alt, o.nw / o.nh, o.nw);
    fit(img);
    if (o.animated && !playing) {
      // Parado: um quadro só, copiado para um canvas.
      const still = el("canvas");
      fit(still);
      img.addEventListener("load", () => {
        const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
        still.width = Math.max(1, img.naturalWidth * k);
        still.height = Math.max(1, img.naturalHeight * k);
        still.getContext("2d")!.drawImage(img, 0, 0, still.width, still.height);
        img.replaceWith(still);
      }, { once: true });
      img.style.visibility = "hidden";
    }
    whole.append(img);
  }
  if (o.animated && controls) {
    const label = playing ? "Pausar GIF" : "Tocar GIF";
    const b = button("", () => ui.toggleGif(o.id), "round-mark");
    b.title = label;
    b.setAttribute("aria-label", label);
    b.append(icon(playing ? "pause" : "play"));
    box.append(el("span", "badge", "GIF"), b);
  }
  return box;
}

const blobs = new Map<string, Promise<string>>();
/** O `<video>` do Linux não aceita o endereço interno das imagens: vai por uma cópia na memória. */
function videoUrl(board: string, src: string): Promise<string> {
  const key = `${board}/${src}`;
  if (!blobs.has(key)) blobs.set(key, mediaUrl(board, src).then((u) => fetch(u)).then((r) => r.blob()).then((b) => URL.createObjectURL(b)));
  return blobs.get(key)!;
}

/** Miniatura para listas. */
export function mini(ui: Ui, o: Item): HTMLElement {
  if (o.type === "video") return videoThumb(o);
  if (o.type === "page" && o.image && settings.previews) return pageImage(ui, o);
  if (o.type === "image") return el("div", "thumb", picture(ui, o, false));
  if (o.type === "stroke") return el("div", "thumb paper", strokeNode(o));
  return el("div", "thumb paper", icon(o.type === "page" ? "link" : o.type === "text" ? "text" : "note"));
}

const pageImage = (ui: Ui, p: Page) => el("div", "thumb", sharpImage(ui.store.id, p.image!));

export function momentChips(ui: Ui, video: Video): HTMLElement | null {
  if (!video.moments.length) return null;
  return el("div", "chips", ...video.moments.map((m) => {
    const b = button("", () => ui.watch(video, m.t), "chip");
    b.append(icon("play"), `${clock(m.t)}${m.label ? ` ${m.label}` : ""}`);
    return b;
  }));
}

export const metaOf = (o: Item) => [kindOf(o), o.type === "video" ? o.channel : o.type === "page" ? o.site : ""].filter(Boolean).join(" · ");

export function playButton(ui: Ui, v: Video): HTMLElement {
  const play = button("", () => ui.watch(v), "play");
  play.append(videoThumb(v), el("span", "round-mark", icon("play")));
  play.setAttribute("aria-label", `Assistir ${titleOf(v)}`);
  return play;
}

/** Marca ou desmarca uma tarefa de um texto ou de uma nota. */
const tick = (ui: Ui, id: string, i: number) => ui.store.change((d) => {
  const o = d.items.find((x) => x.id === id);
  if (o?.type === "text") o.md = toggleTask(o.md, i);
  else if (o?.type === "note") o.text = toggleTask(o.text, i);
});

export function card(ui: Ui, o: Item): HTMLElement {
  switch (o.type) {
    case "video":
      ui.want(o);
      return el("article", "card", playButton(ui, o), el("h4", "", titleOf(o)), el("p", "meta", metaOf(o)), o.why && el("p", "why", o.why), momentChips(ui, o));
    case "page": {
      ui.want(o);
      const link = button("", () => ui.open(o.url), "meta link-out");
      link.title = o.url;
      link.append(icon("link"), metaOf(o));
      return el("article", "card", settings.previews && !!o.image && pageImage(ui, o), el("h4", "", titleOf(o)), settings.previews && !!o.desc && el("p", "desc", o.desc), link, o.why && el("p", "why", o.why));
    }
    case "note": {
      const node = el("article", "note", ui.editing === o.id ? noteArea(ui, o) : markdown(o.text, (i) => tick(ui, o.id, i)));
      node.style.background = NOTE_COLORS[o.color] ?? NOTE_COLORS.amarelo;
      return node;
    }
    case "text": return el("article", "card text", textBody(o, (i) => tick(ui, o.id, i)));
    case "image": return el("article", "card", picture(ui, o), o.why && el("p", "why", o.why));
    case "stroke": return el("article", "drawing", strokeNode(o));
    default: return el("article", "card", el("p", "desc", "Este item é de uma versão mais nova do app."));
  }
}

export function textBody(o: Text, toggle?: (i: number) => void): HTMLElement {
  const body = markdown(o.md, toggle, o.tints);
  Object.assign(body.style, { fontFamily: FONTS[o.font] ?? FONTS.hand, fontSize: `${o.size}px`, color: o.color });
  if (!o.wrap) body.classList.add("nowrap");
  return body;
}

/** Abaixo desta largura o cartão é do tamanho de um ícone: margens menores e sem enfeites (ver .tiny no CSS). */
const TINY = 110;

/** Aplica a altura escolhida: a imagem ou o desenho preenche o que sobra, e um texto nunca fica cortado. */
export function sizeCard(node: HTMLElement, o: Item) {
  if (o.type === "stroke") {
    const ink = node.querySelector("svg")!;
    ink.setAttribute("preserveAspectRatio", "none");
    ink.style.height = o.h ? `${strokeHeight(o)}px` : "";
    return;
  }
  node.classList.toggle("free", !!o.h);
  node.classList.toggle("tiny", o.w < TINY);
  node.style.minHeight = o.h ? `${o.h}px` : "";
}

/** Tudo que muda o desenho do item, fora a posição e o tamanho. Igual quer dizer que não precisa redesenhar. */
export function signature(ui: Ui, o: Item): string {
  const { x: _x, y: _y, w: _w, h: _h, wide: _l, rot: _r, placed: _p, ...rest } = o;
  return JSON.stringify([rest, ui.editing === o.id, o.type === "page" && settings.previews, o.type === "image" && settings.gifs]);
}

/** Largura de um grupo minimizado com este nome, medida fora da tela. */
export function nameMeasurer(): (name: string) => number {
  const bench = el("div", "bench"), text = el("h3"), known = new Map<string, number>();
  const fold = el("span", "fold"), node = el("div", "group folded", el("header", "", fold, text));
  node.style.width = "max-content";
  bench.setAttribute("aria-hidden", "true");
  bench.append(node);
  document.body.append(bench);
  // Com outra letra, a largura muda.
  void document.fonts.ready.then(() => known.clear());
  document.fonts.addEventListener("loadingdone", () => known.clear());
  return (name) => {
    let w = known.get(name);
    if (w === undefined) { text.textContent = name; known.set(name, (w = Math.ceil(node.getBoundingClientRect().width) + 1)); }
    return w;
  };
}

/** Altura real de um item numa largura, medida fora da tela. */
export function measurer(ui: Ui): (o: Item, w: number) => number {
  const bench = el("div", "bench");
  bench.setAttribute("aria-hidden", "true");
  document.body.append(bench);
  const known = new Map<string, number>();
  // Uma letra que chega depois muda as alturas: o que foi medido antes não vale mais.
  document.fonts.addEventListener("loadingdone", () => known.clear());
  return (o, w) => {
    if (o.type === "stroke") return strokeHeight(o, w);
    // Com altura escolhida, mede-se só o mínimo que o conteúdo pede.
    const key = `${w}|${!!o.h}|${signature(ui, o)}`;
    let h = known.get(key);
    if (h === undefined) {
      const node = card(ui, o);
      node.style.width = `${w}px`;
      node.classList.toggle("free", !!o.h);
      node.classList.toggle("tiny", w < TINY);
      bench.replaceChildren(node);
      h = node.offsetHeight;
      bench.replaceChildren();
      if (known.size > 4000) known.clear();
      known.set(key, h);
    }
    return Math.max(h, o.h ?? 0);
  };
}
