/** Barra de opções do desenho e do texto. No quadro fica embaixo; no celular, dentro da tela de desenho. */
import { el, button } from "./dom";
import { icon, type IconName } from "./icons";
import { INKS, type Brush, type Font } from "./model";
import { setting, settings } from "./settings";

const tab = (name: IconName, text: string, on: boolean, run: () => void) => {
  const b = button("", run, "option" + (on ? " on" : ""));
  b.setAttribute("aria-pressed", String(on));
  b.append(icon(name), text);
  return b;
};

function colors(current: string, set: (color: string) => void): HTMLElement[] {
  const dots = INKS.map(([name, css]) => {
    const b = button("", () => set(css), "swatch" + (css === current ? " active" : ""));
    b.style.background = css;
    b.title = name;
    b.setAttribute("aria-label", name);
    return b;
  });
  const own = el("input", "own-color");
  own.type = "color";
  own.value = current || "#1e1e1e";
  own.title = "Outra cor";
  own.setAttribute("aria-label", "Outra cor");
  own.addEventListener("change", () => set(own.value));
  return [el("div", "swatches", ...dots), own];
}

export const BRUSHES: [Brush, IconName, string][] = [["caneta", "pen", "Caneta"], ["marcador", "marker", "Marcador"], ["marca-texto", "highlighter", "Marca-texto"]];

export function drawOptions(done: () => void): HTMLElement[] {
  const size = el("input"), shows = el("output", "", `${settings.size} px`);
  Object.assign(size, { type: "range", min: "1", max: "48", value: String(settings.size) });
  size.setAttribute("aria-label", "Tamanho do traço");
  size.addEventListener("input", () => { setting({ size: Number(size.value) }); shows.textContent = `${size.value} px`; });
  size.addEventListener("change", done);
  return [
    el("div", "option-group", ...BRUSHES.map(([b, i, t]) => tab(i, t, settings.brush === b, () => { setting({ brush: b }); done(); }))),
    el("div", "option-group size", size, shows),
    el("div", "option-group", ...colors(settings.ink, (ink) => { setting({ ink }); done(); })),
  ];
}

export interface TextStyle { font: Font; color: string; wrap: boolean }

/** `picked` é a cor do trecho selecionado no editor. Com ele, a cor muda só ali. */
export function textOptions(now: TextStyle, set: (patch: Partial<TextStyle>) => void, picked?: string): HTMLElement[] {
  const fonts: [Font, IconName, string][] = [["hand", "hand", "Manuscrita"], ["normal", "normal", "Normal"], ["code", "code", "Código"]];
  return [
    el("div", "option-group", ...fonts.map(([f, i, t]) => tab(i, t, now.font === f, () => set({ font: f })))),
    el("div", "option-group", tab("wrap", "Quebra automática", now.wrap, () => set({ wrap: !now.wrap }))),
    el("div", "option-group", picked !== undefined && el("span", "option-note", "Só o trecho"), ...colors(picked ?? now.color, (color) => set({ color }))),
  ];
}
