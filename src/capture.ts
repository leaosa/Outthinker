/**
 * Lê o que foi colado (Ctrl+V) ou solto na janela. Um arrasto pode trazer vários formatos ao mesmo tempo
 * (texto, HTML, links, arquivos); aqui tudo vira um conteúdo só: texto, links e imagens.
 */
import { findVideos, type VideoRef } from "./youtube";

export interface Captured {
  text: string;
  videos: VideoRef[];
  urls: string[];
  /** Arquivos ou endereços de imagem. */
  images: (File | string)[];
  files: File[];
}

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
/** Valores que são imagens embutidas (data:), não texto nem link de verdade. */
const isDataUrl = (v: string) => /^\s*data:/i.test(v);
const isVideoUrl = (v: string) => /\.(mp4|webm|m4v)(\?|#|$)/i.test(v);
const isImageUrl = (v: string) => /\.(png|jpe?g|gif|webp|avif)(\?|#|$)/i.test(v);
const isPicture = (f: File) => /^image\//.test(f.type) || /^video\/(mp4|webm)$/.test(f.type);

/** Separa um texto qualquer em vídeos, outros links e o que sobra. */
export function readText(text: string): Captured {
  const videos = findVideos(text), urls = new Set<string>();
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(/[.,;!]+$/, "");
    if (!findVideos(url).length) urls.add(url);
  }
  // Só o link (ou só links): não há texto para guardar.
  const rest = text.replace(URL_RE, "").replace(/\b(?:www\.|m\.)?(?:youtu\.be|youtube\.com)\/\S+/gi, "").trim();
  const images = [...urls].filter((u) => isImageUrl(u) || isVideoUrl(u));
  images.forEach((u) => urls.delete(u));
  return { text: rest ? text.replace(/\r\n/g, "\n").trim() : "", videos, urls: [...urls], images, files: [] };
}

export function readTransfer(dt: DataTransfer): Captured {
  const get = (type: string) => { const v = dt.getData(type); return isDataUrl(v) ? "" : v; };
  const html = dt.getData("text/html"), all = [...dt.files];
  const images: (File | string)[] = all.filter(isPicture), files = all.filter((f) => !isPicture(f));
  let text = get("text/plain");
  const list = get("text/uri-list").split(/\r?\n/).filter((l) => /^https?:/i.test(l)).map((l) => l.trim());

  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    // Ao copiar um GIF de um site, o navegador entrega uma cópia PNG parada como arquivo. O endereço original
    // (GIF, WebP animado ou vídeo) vem no HTML: ele ganha.
    const original = [...doc.querySelectorAll("video[src], video source[src], img[src]")].map((n) => n.getAttribute("src") ?? "")
      .find((src) => /^https?:/i.test(src) && !/\.(png|jpe?g)(\?|#|$)/i.test(src));
    const still = images.length === 1 && /^image\/(png|jpeg|bmp)$/.test((images[0] as File).type);
    if (still && original && /\.(gif|webp|mp4|webm)(\?|#|$)/i.test(original)) images[0] = original;
    else if (!images.length) {
      const srcs = [...doc.querySelectorAll("img[src]")].map((n) => n.getAttribute("src") ?? "");
      images.push(...new Set(srcs.filter((s) => s.startsWith("data:image/") || /^https?:/i.test(s))));
    }
    // HTML formatado (WhatsApp, navegador) vira Markdown, mantendo negrito, listas etc.
    if (doc.body.querySelector("strong, b, em, i, del, s, strike, code, ul, ol, blockquote, h1, h2, h3, a")) text = htmlToMarkdown(doc.body) || text;
    if (!text) text = doc.body.textContent ?? "";
  }
  // Uma imagem copiada traz junto o próprio endereço: a imagem já basta.
  if (images.length && !text.replace(URL_RE, "").replace(/[[\]()!]/g, "").trim()) return { text: "", videos: [], urls: [], images, files };
  const found = readText([...new Set([text, ...list.filter((u) => !text.includes(u))])].filter(Boolean).join("\n"));
  return { ...found, images: [...images, ...found.images], files };
}

/** Converte HTML simples em Markdown. Pensado para o HTML que o WhatsApp manda. */
export function htmlToMarkdown(root: Element): string {
  const BLOCK = new Set(["P", "DIV", "LI", "H1", "H2", "H3", "H4", "BLOCKQUOTE", "UL", "OL", "PRE", "TR"]);
  const isBlock = (el: Element) =>
    BLOCK.has(el.tagName) || /display:\s*block/i.test(el.getAttribute("style") ?? "");

  const walk = (node: Node, ctx: { list?: "ul" | "ol"; index?: number }): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof Element)) return "";
    const tag = node.tagName;
    if (tag === "BR") return "\n";
    if (tag === "IMG" || tag === "SCRIPT" || tag === "STYLE") return "";

    const inner = (c = ctx) => Array.from(node.childNodes).map((n) => walk(n, c)).join("");
    const wrap = (mark: string) => {
      const t = inner();
      // O marcador vai colado no texto: "**negrito** " e não "** negrito **".
      const m = t.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
      return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : t;
    };

    switch (tag) {
      case "STRONG": case "B": return wrap("**");
      case "EM": case "I": return wrap("*");
      case "DEL": case "S": case "STRIKE": return wrap("~~");
      case "CODE": return node.parentElement?.tagName === "PRE" ? inner() : "`" + inner() + "`";
      case "PRE": return "\n```\n" + inner().replace(/\n$/, "") + "\n```\n";
      case "A": {
        const href = node.getAttribute("href") ?? "";
        const t = inner().trim();
        if (!/^https?:/i.test(href)) return inner();
        return !t || t === href ? href : `[${t}](${href})`;
      }
      case "H1": return "\n# " + inner().trim() + "\n";
      case "H2": return "\n## " + inner().trim() + "\n";
      case "H3": case "H4": return "\n### " + inner().trim() + "\n";
      case "UL": case "OL": {
        let i = 0;
        const kind = tag === "UL" ? "ul" : "ol";
        const items = Array.from(node.children)
          .filter((c) => c.tagName === "LI")
          .map((li) => walk(li, { list: kind, index: ++i }));
        return "\n" + items.join("") + "\n";
      }
      case "LI": {
        const marker = ctx.list === "ol" ? `${ctx.index ?? 1}. ` : "- ";
        return marker + inner({}).trim().replace(/\n+/g, " ") + "\n";
      }
      case "BLOCKQUOTE":
        return "\n" + inner().trim().split("\n").map((l) => "> " + l).join("\n") + "\n";
    }
    const t = inner();
    return isBlock(node) && !t.endsWith("\n") ? t + "\n" : t;
  };

  return walk(root, {})
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
