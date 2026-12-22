/**
 * Recorte de imagem: abre a imagem inteira numa janela dentro do app, com um retângulo que se arrasta e se
 * redimensiona pelos cantos e pelas bordas. Devolve frações (0 a 1), para valer em qualquer tamanho.
 */
import { button, el } from "./dom";
import type { Crop } from "./model";

export type CropResult = Crop | "reset" | null;

const MIN = 0.04; // recorte mínimo: 4% da imagem

export function openCropper(src: string, current?: Crop, video = false): Promise<CropResult> {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "cropper";
    const card = document.createElement("div");
    card.className = "cropper-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Recortar imagem");
    const title = el("header", "", el("h2", "", "Recortar imagem"), el("span", "muted", "A imagem original continua guardada."));
    const stage = document.createElement("div");
    stage.className = "cropper-stage";
    const media = video ? document.createElement("video") : document.createElement("img");
    if (media instanceof HTMLVideoElement) {
      media.muted = true;
      media.loop = true;
      media.autoplay = true;
      media.playsInline = true;
    }
    media.src = src;
    media.draggable = false;
    const box = document.createElement("div");
    box.className = "cropper-box";
    for (const h of ["n", "e", "s", "w", "nw", "ne", "se", "sw"]) {
      const handle = document.createElement("span");
      handle.className = `cropper-handle ${h}`;
      handle.dataset.h = h;
      box.append(handle);
    }
    const shade = document.createElement("div");
    shade.className = "cropper-shade";
    stage.append(media, shade, box);

    const buttons = document.createElement("div");
    buttons.className = "cropper-buttons";
    buttons.append(
      button("Imagem inteira", () => done("reset"), "soft"),
      button("Cancelar", () => done(null), "plain"),
      button("Recortar", () => done({ ...crop }), "primary"),
    );
    card.append(title, stage, buttons);
    back.append(card);
    document.body.append(back);

    let crop: Crop = current ? { ...current } : { x: 0, y: 0, w: 1, h: 1 };
    const render = () => {
      Object.assign(box.style, {
        left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`,
      });
      // Escurece só fora do recorte (furo no meio).
      const [l, t, r, b] = [crop.x, crop.y, crop.x + crop.w, crop.y + crop.h].map((v) => `${v * 100}%`);
      shade.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l} ${t}, ${r} ${t}, ${r} ${b}, ${l} ${b}, ${l} ${t})`;
    };
    render();

    // Arrastar: dentro do retângulo move, nas alças redimensiona.
    let drag: { h: string; x: number; y: number; start: Crop } | null = null;
    box.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      box.setPointerCapture(e.pointerId);
      const h = (e.target as HTMLElement).dataset.h ?? "move";
      drag = { h, x: e.clientX, y: e.clientY, start: { ...crop } };
    });
    box.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const r = media.getBoundingClientRect();
      const dx = (e.clientX - drag.x) / r.width;
      const dy = (e.clientY - drag.y) / r.height;
      const s = drag.start;
      let { x, y, w, h } = s;
      if (drag.h === "move") {
        x = clamp(s.x + dx, 0, 1 - s.w);
        y = clamp(s.y + dy, 0, 1 - s.h);
      } else {
        if (drag.h.includes("w")) { x = clamp(s.x + dx, 0, s.x + s.w - MIN); w = s.x + s.w - x; }
        if (drag.h.includes("e")) w = clamp(s.w + dx, MIN, 1 - s.x);
        if (drag.h.includes("n")) { y = clamp(s.y + dy, 0, s.y + s.h - MIN); h = s.y + s.h - y; }
        if (drag.h.includes("s")) h = clamp(s.h + dy, MIN, 1 - s.y);
      }
      crop = { x, y, w, h };
      render();
    });
    box.addEventListener("pointerup", () => (drag = null));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") done(null);
      else if (e.key === "Enter") done({ ...crop });
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    back.addEventListener("pointerdown", (e) => {
      if (e.target === back) done(null);
    });

    function done(result: CropResult) {
      window.removeEventListener("keydown", onKey, true);
      back.remove();
      // Recorte que pega a imagem toda é o mesmo que não recortar.
      if (result && result !== "reset" && result.x < 0.001 && result.y < 0.001 && result.w > 0.999 && result.h > 0.999) result = "reset";
      resolve(result);
    }
  });
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
