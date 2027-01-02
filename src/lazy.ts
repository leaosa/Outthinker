/** Carregamento sob demanda: a imagem só é pedida quando está perto de aparecer. Até lá fica a cor média dela. */

type Seen = (near: boolean) => void;
const MARGIN = "500px";
const watchers = new WeakMap<Element, Seen>();
const observers = new WeakMap<Element, IntersectionObserver>();
let waiting: Element[] = [];

/** Avisa quando o elemento chega perto da parte visível e quando sai. */
export function whenNear(node: Element, fn: Seen) {
  watchers.set(node, fn);
  // Espera o elemento entrar na tela, para saber em qual área de rolagem ele está.
  if (waiting.push(node) === 1) queueMicrotask(flush);
}

function flush() {
  const list = waiting;
  waiting = [];
  for (const node of list) {
    if (!node.isConnected) continue;
    const root = node.closest(".board, .scroll, .panel-body, .cells") ?? document.body;
    let o = observers.get(root);
    if (!o) {
      o = new IntersectionObserver((entries) => entries.forEach((e) => watchers.get(e.target)?.(e.isIntersecting)), { root: root === document.body ? null : root, rootMargin: MARGIN });
      observers.set(root, o);
    }
    o.observe(node);
  }
}

/** Endereços que já carregaram: ao redesenhar um cartão, a imagem volta na hora, sem piscar. */
export const ready = new Set<string>();

export function lazyImage(url: () => string | Promise<string>, alt = "", onFail?: () => void): HTMLImageElement {
  const img = document.createElement("img");
  img.alt = alt;
  img.draggable = false;
  img.decoding = "async";
  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    const src = await url();
    if (!src) return onFail?.();
    if (!ready.has(src)) img.classList.add("loading");
    img.addEventListener("load", () => { ready.add(src); img.classList.remove("loading"); }, { once: true });
    img.addEventListener("error", () => { img.hidden = true; onFail?.(); }, { once: true });
    img.src = src;
  };
  const now = url();
  if (typeof now === "string" && ready.has(now)) void start();
  else whenNear(img, (near) => near && void start());
  return img;
}
