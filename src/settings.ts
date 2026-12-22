/** Preferências deste aparelho. Não entram no arquivo do quadro. */
import type { Brush, Font } from "./model";

const KEY = "outthinker.preferencias";
export const GRIDS = ["none", "dots", "lines"] as const;
export type Grid = (typeof GRIDS)[number];

const defaults = {
  grid: "dots" as Grid, gridSize: 20, snap: true, previews: true, gifs: true, wrap: true, toolbar: true, titlebar: true, panel: true,
  brush: "caneta" as Brush, size: 4, ink: "#1e1e1e", font: "hand" as Font, textColor: "#1e1e1e",
};
export type Settings = typeof defaults;

let saved: Partial<Settings> = {};
try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { /* preferências ilegíveis: volta ao padrão */ }
export const settings: Settings = { ...defaults, ...saved };

export function setting(patch: Partial<Settings>) {
  Object.assign(settings, patch);
  localStorage.setItem(KEY, JSON.stringify(settings));
}
