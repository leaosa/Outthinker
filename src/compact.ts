/**
 * Diminui os arquivos de imagem guardados, sem mudar nenhum pixel. Vale para todos os quadros do aparelho, também os
 * feitos antes de isto existir. Roda aos poucos, uma imagem por vez, só quando a pessoa está parada.
 */
import { boards, inApp } from "./boards";

const START = 6000, QUIET = 2500;
let current = () => "", running = false, again = false, touched = 0;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
if (inApp) for (const t of ["pointerdown", "pointermove", "wheel", "keydown"]) window.addEventListener(t, () => (touched = performance.now()), { passive: true, capture: true });

/** Chamado ao abrir o app, com quem sabe qual é o quadro aberto, e a cada imagem nova. */
export function compactSoon(which?: () => string) {
  if (which) current = which;
  again = true;
  if (inApp && !running) void run();
}

async function run() {
  running = true;
  await wait(START);
  try {
    while (again) {
      again = false;
      for (let more = true; more;) {
        while (document.hidden || performance.now() - touched < QUIET) await wait(1000);
        const began = performance.now();
        more = await boards.compactNext(current());
        // Descansa o dobro do que trabalhou: o computador não esquenta.
        if (more) await wait((performance.now() - began) * 2);
      }
    }
  } catch { /* disco cheio ou arquivo em uso: tenta de novo na próxima vez */ }
  running = false;
}
