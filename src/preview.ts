/**
 * Prévia de links: título, descrição, imagem e site, lidos do oEmbed ou das tags Open Graph da página.
 * A busca é feita pelo lado nativo (comando fetch_preview). No navegador de teste não há acesso.
 */
import { invoke } from "@tauri-apps/api/core";
import { inApp } from "./boards";

export interface Preview {
  url: string;
  title: string;
  description: string;
  site: string;
  image?: string; // data: URL
}

/** Título e canal de um vídeo do YouTube. */
export async function videoInfo(yt: string): Promise<{ title: string; channel: string } | null> {
  if (!inApp) return null;
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${yt}`)}`;
    const o = JSON.parse(await invoke<string>("fetch_preview", { url, kind: "json" })) as OEmbed;
    return o.title ? { title: o.title, channel: o.author_name ?? "" } : null;
  } catch {
    return null;
  }
}

/** Descrição e gênero de um vídeo, lidos da página dele, sem chave de API. Usados só para escolher a categoria. */
export async function videoAbout(yt: string): Promise<{ about: string; genre: string } | null> {
  if (!inApp) return null;
  return invoke<string>("fetch_preview", { url: `https://www.youtube.com/watch?v=${yt}`, kind: "html" }).then(readAbout).catch(() => null);
}
/** Nulo quando a página não é a do vídeo (aviso de cookies ou verificação). */
export function readAbout(html: string): { about: string; genre: string } | null {
  const json = <T>(key: string, value: string, none: T): T => {
    const m = html.match(new RegExp(`"${key}":(${value})`));
    try { return m ? (JSON.parse(m[1]) as T) : none; } catch { return none; }
  };
  const text = '"(?:[^"\\\\]|\\\\.)*"';
  const long = json("shortDescription", text, ""), genre = json("category", text, ""), tags = json<string[]>("keywords", `\\[(?:${text},?)*\\]`, []);
  if (!long && !genre) return null;
  // Links, redes sociais e patrocínio falam do canal, não do vídeo.
  const lines = long.split("\n").map((l) => l.trim()).filter((l) => l && !/https?:|www\.|@|instagram|patreon|apoia\.?se|inscreva|subscribe|cupom|patroc|sponsor/i.test(l));
  return { about: `${lines.join(" ").slice(0, 300)} ${tags.join(", ").slice(0, 200)}`.trim(), genre };
}

/** Baixa uma imagem da internet pelo lado nativo, que não tem o bloqueio de CORS. Devolve um data: URL. */
export async function download(src: string): Promise<string | null> {
  if (!inApp) return null;
  return invoke<string>("fetch_preview", { url: src, kind: "image" }).catch(() => null);
}

/**
 * Sites que montam a página com JavaScript (vídeos, redes sociais) quase não
 * têm tags de prévia no HTML. Para eles, o oEmbed oficial é bem mais confiável.
 */
const OEMBED: [RegExp, string][] = [
  [/^(www\.|mobile\.)?(twitter|x)\.com$/, "https://publish.twitter.com/oembed?omit_script=1&url="],
  [/^(www\.|m\.|vm\.)?tiktok\.com$/, "https://www.tiktok.com/oembed?url="],
  [/^open\.spotify\.com$/, "https://open.spotify.com/oembed?url="],
  [/^(www\.)?vimeo\.com$/, "https://vimeo.com/api/oembed.json?url="],
  [/^(www\.)?dailymotion\.com$|^dai\.ly$/, "https://www.dailymotion.com/services/oembed?url="],
  [/^(www\.|old\.)?reddit\.com$/, "https://www.reddit.com/oembed?url="],
];

interface OEmbed {
  title?: string;
  author_name?: string;
  provider_name?: string;
  thumbnail_url?: string;
  html?: string;
}

async function oembed(request: string, url: string, host: string): Promise<Preview | null> {
  const raw = await invoke<string>("fetch_preview", { url: request, kind: "json" });
  const o = JSON.parse(raw) as OEmbed;
  // Tweet: o texto vem dentro do HTML do oEmbed.
  const tweet = o.html ? new DOMParser().parseFromString(o.html, "text/html").querySelector("p")?.textContent?.trim() : "";
  const title = o.title?.trim() || (o.author_name ? `${o.author_name}` : "");
  if (!title && !tweet) return null;
  const image = o.thumbnail_url ? await fetchImage(o.thumbnail_url) : undefined;
  return {
    url,
    title: title || host,
    description: tweet || (o.title && o.author_name ? o.author_name : ""),
    site: o.provider_name || host,
    image,
  };
}

const fetchImage = (src: string) => invoke<string>("fetch_preview", { url: src, kind: "image" }).catch(() => undefined);

export async function getPreview(url: string): Promise<Preview | null> {
  if (!inApp) return null;
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  const provider = OEMBED.find(([re]) => re.test(new URL(url).hostname));
  if (provider) {
    const viaOembed = await oembed(provider[1] + encodeURIComponent(url), url, host).catch(() => null);
    if (viaOembed) return viaOembed;
  }
  try {
    const html = await invoke<string>("fetch_preview", { url, kind: "html" });
    const doc = new DOMParser().parseFromString(html, "text/html");
    const meta = (...keys: string[]) => {
      for (const k of keys) {
        const el = doc.querySelector(`meta[property="${k}" i], meta[name="${k}" i], meta[itemprop="${k}" i]`);
        const v = el?.getAttribute("content")?.trim();
        if (v) return v;
      }
      return "";
    };
    const ogTitle = meta("og:title", "twitter:title", "name");
    // Sem tags de prévia, mas a página aponta um oEmbed: usa ele.
    const discovered = doc.querySelector<HTMLLinkElement>('link[type="application/json+oembed"]')?.getAttribute("href");
    if (!ogTitle && discovered) {
      const viaLink = await oembed(new URL(discovered, url).href, url, host).catch(() => null);
      if (viaLink) return viaLink;
    }
    const title = ogTitle || doc.title.trim() || host;
    const description = meta("og:description", "twitter:description", "description");
    const site = meta("og:site_name", "application-name") || host;

    let image: string | undefined;
    const rawImage =
      meta("og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src", "image") ||
      doc.querySelector('link[rel="image_src"]')?.getAttribute("href") ||
      "";
    if (rawImage) image = await fetchImage(new URL(rawImage, url).href);
    return { url, title, description, site, image };
  } catch {
    return null; // sem rede, página fora do ar ou bloqueada: fica só o link
  }
}
