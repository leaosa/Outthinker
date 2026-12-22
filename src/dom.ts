import { icon, type IconName } from "./icons";

type Child = Node | string | null | false | undefined;

/** Cria um elemento. Textos entram sempre como texto, nunca como HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c): c is Node | string => !!c));
  return node;
}

export function button(label: string, run: (e: MouseEvent) => void, className = ""): HTMLButtonElement {
  const b = el("button", className, label);
  b.type = "button";
  b.addEventListener("click", run);
  return b;
}

export function iconButton(name: IconName, tip: string, run: (e: MouseEvent) => void, className = ""): HTMLButtonElement {
  const b = button("", run, `tool-button ${className}`.trim());
  b.title = tip;
  b.setAttribute("aria-label", tip);
  b.append(icon(name));
  return b;
}
