/** Separa as linhas de um print em notas: o que está junto fica junto, o que está longe vira outra nota. */
import type { Line } from "./engine";

/** Um trecho do print, com o lugar em frações (0 a 1) da imagem. */
export interface Block { text: string; x: number; y: number; w: number; h: number;
  /** Parece uma nota? Relógio, títulos soltos e botões começam de fora. */
  on: boolean }

const letters = (t: string) => t.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
/** Ícones e fios lidos como letra: pouca certeza ou quase nenhuma letra. */
const junk = (l: Line) => l.conf < 35 || letters(l.text) < 2 || letters(l.text) / l.text.replace(/\s/g, "").length < 0.5;
/** A hora que os apps de conversa põem no canto de cada mensagem. */
const stamp = (l: Line) => /^\d{1,2}:\d{2}\W?( ?[ap]m)?( \S{1,3}){0,2}$/i.test(l.text);
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

export function toBlocks(all: Line[], width: number, height: number): Block[] {
  const lines = all.filter((l) => stamp(l) || !junk(l)).sort((a, b) => a.y - b.y || a.x - b.x);
  const groups: Line[][] = [], closed = new Set<Line[]>();
  for (const l of lines) {
    if (stamp(l)) {
      // A hora fecha a mensagem ao lado ou logo acima dela: a linha seguinte já é de outra.
      for (const g of groups) { const last = g[g.length - 1]; if (!stamp(last) && l.y > last.y - last.h && l.y - (last.y + last.h) < last.h * 1.5) closed.add(g); }
      groups.push([l]);
      continue;
    }
    const near = groups.filter((g) => {
      if (stamp(g[0]) || closed.has(g)) return false;
      const last = g[g.length - 1], left = Math.min(...g.map((o) => o.x)), right = Math.max(...g.map((o) => o.x + o.w));
      const shared = Math.min(right, l.x + l.w) - Math.max(left, l.x), gap = l.y - (last.y + last.h);
      return shared > Math.min(right - left, l.w) * 0.4 && gap < Math.min(last.h, l.h) * 1.7 && gap > -l.h;
    });
    const home = near.sort((a, b) => Math.abs(a[0].x - l.x) - Math.abs(b[0].x - l.x))[0];
    if (home) home.push(l);
    else groups.push([l]);
  }
  return groups.map((g) => {
    const x = Math.min(...g.map((l) => l.x)), y = Math.min(...g.map((l) => l.y)), r = Math.max(...g.map((l) => l.x + l.w)), b = Math.max(...g.map((l) => l.y + l.h));
    const text = flow(g, r);
    const status = y < height * 0.07 && /^\D{0,3}\d{1,2}[:.h]\d{2}\b/.test(text) && g.length === 1;
    return { text, x: x / width, y: y / height, w: (r - x) / width, h: (b - y) / height, on: !status && !stamp(g[0]) && (g.length > 1 || closed.has(g) || letters(text) >= 24) };
  });
}

/** Desfaz a quebra que só existia porque a tela era estreita. */
function flow(lines: Line[], right: number): string {
  const tall = median(lines.map((l) => l.h));
  return lines.reduce((text, l, i) => {
    if (!i) return l.text;
    const before = lines[i - 1], full = right - (before.x + before.w) < tall * 5;
    const goesOn = full && /^\p{Ll}/u.test(l.text) && !/[.:;!?]$/.test(before.text);
    return text + (goesOn ? " " : "\n") + l.text;
  }, "");
}
