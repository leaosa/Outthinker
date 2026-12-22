/**
 * Player oficial do YouTube numa área própria. Quando o vídeo termina, uma capa
 * cobre os vídeos relacionados, que o YouTube não deixa desligar.
 */
import { embedUrl, thumbUrl, type VideoRef } from "./youtube";

const ENDED = 0;
const ERRORS: Record<number, string> = {
  2: "Este link não parece ser de um vídeo válido.",
  5: "O player não conseguiu tocar este vídeo.",
  100: "Este vídeo foi removido ou é privado.",
  101: "O dono deste vídeo não permite tocá-lo fora do YouTube.",
  150: "O dono deste vídeo não permite tocá-lo fora do YouTube.",
  153: "O YouTube não reconheceu o app (erro 153).",
};

export function errorText(code: number): string {
  return ERRORS[code] ?? `O YouTube devolveu o erro ${code}.`;
}

export class Player {
  /** Segundo em que o vídeo está. */
  time = 0;
  private video: VideoRef | null = null;
  private frame: HTMLIFrameElement | null = null;
  private cover = document.createElement("div");

  /** `relay` é a página do Linux que fica entre o app e o player (ver src-tauri/src/player.rs). */
  constructor(private box: HTMLElement, private openOutside: (id: string) => void, private relay: () => string | null = () => null) {
    this.cover.className = "cover";
    window.addEventListener("message", (e) => this.onMessage(e));
  }

  play(video: VideoRef) {
    this.stop();
    this.video = video;
    this.time = video.start;
    const frame = document.createElement("iframe");
    frame.title = "Player do YouTube";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    // Sem o endereço de origem o YouTube recusa o player (erro 153).
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    const relay = this.relay();
    frame.src = relay ? `${relay}/player?v=${video.id}&start=${video.start}` : embedUrl(video, location.origin);
    // Pede os avisos do player: estado e erros.
    frame.addEventListener("load", () => {
      frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
    });
    this.frame = frame;
    this.box.replaceChildren(frame);
  }

  stop() {
    this.frame = null;
    this.video = null;
    this.box.replaceChildren();
  }

  private onMessage(e: MessageEvent) {
    if (!this.frame || !this.video || e.source !== this.frame.contentWindow) return;
    let data: { event?: string; info?: unknown };
    try {
      data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    if (!data || typeof data !== "object") return;
    if (data.event === "onError") return this.showCover(errorText(Number(data.info)), true);
    const info = data?.info;
    const time = (info as { currentTime?: number } | null)?.currentTime;
    if (typeof time === "number") this.time = time;
    const state = typeof info === "number" ? info : (info as { playerState?: number } | null)?.playerState;
    if ((data?.event === "onStateChange" || data?.event === "infoDelivery") && state === ENDED) {
      this.showCover("", false);
    }
  }

  private showCover(message: string, failed: boolean) {
    const video = this.video;
    if (!video || this.cover.isConnected) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    const button = (text: string, run: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", run);
      return b;
    };
    this.cover.style.backgroundImage = `url("${thumbUrl(video.id)}")`;
    const card = document.createElement("div");
    card.className = "cover-card";
    if (message) {
      const p = document.createElement("p");
      p.textContent = message;
      card.append(p);
    }
    card.append(
      failed
        ? button("Abrir no YouTube", () => this.openOutside(video.id))
        : button("Ver de novo", () => this.play({ ...video, start: 0 })),
    );
    this.cover.replaceChildren(card);
    // Só a capa fica na tela; o player sai para o som e os relacionados sumirem.
    this.frame = null;
    this.box.replaceChildren(this.cover);
  }
}
