/** Barra de título do próprio app. No Android não existe janela, então ela não aparece. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inApp, isAndroid } from "./boards";

export function setupTitlebar(beforeClose: () => Promise<void>) {
  if (!inApp || isAndroid) return;
  const win = getCurrentWindow();
  const bar = document.createElement("div");
  bar.className = "titlebar";
  bar.setAttribute("data-tauri-drag-region", "");

  const lights = document.createElement("div");
  lights.className = "traffic-lights";
  const button = (cls: string, title: string, glyph: string, run: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `light ${cls}`;
    b.title = title;
    b.textContent = glyph;
    b.addEventListener("click", run);
    return b;
  };
  lights.append(
    button("close", "Fechar", "×", () => void win.close()),
    button("min", "Minimizar", "−", () => void win.minimize()),
    button("max", "Maximizar", "+", () => void win.toggleMaximize()),
  );
  const title = document.createElement("span");
  title.className = "titlebar-title";
  title.textContent = document.title;
  title.setAttribute("data-tauri-drag-region", "");
  bar.append(lights, title);
  document.body.prepend(bar);
  document.body.classList.add("windowed");

  // Fechar (também com Alt+F4) espera o quadro ser salvo.
  void win.onCloseRequested(() => beforeClose());

  const syncMaximized = async () => document.body.classList.toggle("maximized", await win.isMaximized());
  void syncMaximized();
  void win.onResized(() => void syncMaximized());
}
