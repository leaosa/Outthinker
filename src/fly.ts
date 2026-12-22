/** Animação de abrir e fechar: a miniatura cresce até virar o player e depois volta para o cartão. */
import { el } from "./dom";
import { thumbUrl } from "./youtube";

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
export const OPEN_MS = 300;
export const CLOSE_MS = 240;

/** Quem pediu menos movimento no sistema não vê animação. */
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let last: Element | null = null;
window.addEventListener("click", (e) => (last = e.target instanceof Element ? e.target : null), true);

/** Lugar da miniatura do vídeo na tela: primeiro onde a pessoa clicou, depois o cartão, depois a prévia. */
export function thumbRect(id: string): DOMRect | null {
  const clicked = last?.isConnected ? last.closest(".details, .card, .near-item")?.querySelector(".thumb") : null;
  // O quadro livre e a coluna podem ter o mesmo cartão, um deles escondido.
  const cards = [...document.querySelectorAll<HTMLElement>(".item[data-id], article[data-id]")].filter((n) => n.dataset.id === id).map((n) => n.querySelector(".thumb"));
  const preview = document.querySelector(".details .thumb");
  for (const node of [clicked, ...cards, preview]) {
    const r = node?.getBoundingClientRect();
    if (r && r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth) return r;
  }
  return null;
}

/** Leva uma cópia da miniatura de um retângulo ao outro. */
export function fly(yt: string, from: DOMRect, to: DOMRect, ms: number): { done: Promise<unknown>; ghost: HTMLElement } {
  const img = el("img");
  img.src = thumbUrl(yt);
  img.alt = "";
  img.addEventListener("error", () => (img.hidden = true));
  const ghost = el("div", "ghost-thumb", img);
  // Fica no tamanho maior e encolhe por transform: assim a imagem não perde nitidez.
  const big = from.width > to.width ? from : to;
  Object.assign(ghost.style, { left: `${big.left}px`, top: `${big.top}px`, width: `${big.width}px`, height: `${big.height}px` });
  const at = (r: DOMRect) => `translate(${r.left - big.left}px, ${r.top - big.top}px) scale(${r.width / big.width}, ${r.height / big.height})`;
  document.body.append(ghost);
  const done = ghost.animate([{ transform: at(from) }, { transform: at(to) }], { duration: ms, easing: EASE, fill: "both" }).finished.catch(() => {});
  return { done, ghost };
}
