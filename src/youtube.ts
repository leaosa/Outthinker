/** Links do YouTube: descobrir o vídeo e montar o endereço do player oficial. */

export interface VideoRef {
  id: string;
  /** Segundo em que o vídeo começa (links com ?t=). */
  start: number;
}

/** Lê "90", "90s", "1m30s" ou "1h2m3s". */
function seconds(value: string | null): number {
  if (!value) return 0;
  if (/^\d+s?$/.test(value)) return parseInt(value, 10);
  const m = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

function fromUrl(text: string): VideoRef | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id = "";
  if (host === "youtu.be") id = u.pathname.split("/")[1] ?? "";
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/]+)/)?.[1] ?? "";
  }
  if (!/^[\w-]{11}$/.test(id)) return null;
  return { id, start: seconds(u.searchParams.get("t") ?? u.searchParams.get("start")) };
}

/** Acha o primeiro vídeo num texto qualquer (o Compartilhar pode mandar título e link juntos). */
export function findVideo(text: string): VideoRef | null {
  for (const word of text.split(/[\s<>"']+/)) {
    if (!/youtu/i.test(word)) continue;
    const video = fromUrl(word.replace(/^[([]+|[)\],.;!]+$/g, ""));
    if (video) return video;
  }
  return null;
}

export function embedUrl(video: VideoRef, origin: string): string {
  const q = new URLSearchParams({
    autoplay: "1",
    playsinline: "1",
    rel: "0", // o YouTube só limita os relacionados ao mesmo canal; a capa do fim cobre o resto
    iv_load_policy: "3", // sem anotações
    enablejsapi: "1",
    origin,
  });
  if (video.start) q.set("start", String(video.start));
  return `https://www.youtube-nocookie.com/embed/${video.id}?${q}`;
}

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const thumbUrl = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Todos os vídeos de um texto, sem repetir. */
export function findVideos(text: string): VideoRef[] {
  const out = new Map<string, VideoRef>();
  for (const word of text.split(/[\s<>"']+/)) {
    const v = findVideo(word);
    if (v && !out.has(v.id)) out.set(v.id, v);
  }
  return [...out.values()];
}
