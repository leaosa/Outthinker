/** Cores em trechos de um texto. Ficam ao lado do Markdown, em posições dele, para o texto não ganhar códigos no meio. */
export interface Tint { from: number; to: number; color: string }

/** Pinta de `from` até `to`. Sem cor, o trecho volta para a cor do texto todo. */
export function paint(tints: Tint[], from: number, to: number, color?: string): Tint[] {
  const all = tints.flatMap((t) => [{ ...t, to: Math.min(t.to, from) }, { ...t, from: Math.max(t.from, to) }]);
  if (color) all.push({ from, to, color });
  const out: Tint[] = [];
  for (const t of all.filter((x) => x.from < x.to).sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && last.to === t.from && last.color === t.color) last.to = t.to;
    else out.push(t);
  }
  return out;
}

/** Acompanha uma troca no texto: `from` a `to` viraram `length` letras. O que se escreve na beirada fica fora da cor. */
export function shift(tints: Tint[], from: number, to: number, length: number): Tint[] {
  const by = length - (to - from);
  return tints.map((t) => ({
    ...t,
    from: t.from >= to ? t.from + by : t.from > from ? from + length : t.from,
    to: t.to > to || (t.to === to && from < to && t.from < from) ? t.to + by : Math.min(t.to, from),
  })).filter((t) => t.from < t.to);
}

/** O trecho que mudou entre dois textos: o que sobra entre o começo e o fim iguais. */
export function changed(before: string, after: string): { from: number; to: number; length: number } {
  const most = Math.min(before.length, after.length);
  let from = 0, tail = 0;
  while (from < most && before[from] === after[from]) from++;
  while (tail < most - from && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { from, to: before.length - tail, length: after.length - tail - from };
}

/** Corta de `from` a `to` nas trocas de cor. */
export function pieces(tints: Tint[], from: number, to: number): { from: number; to: number; color?: string }[] {
  const out: { from: number; to: number; color?: string }[] = [];
  let at = from;
  for (const t of tints) {
    if (t.to <= at || t.from >= to) continue;
    if (t.from > at) out.push({ from: at, to: t.from });
    out.push({ from: Math.max(at, t.from), to: Math.min(to, t.to), color: t.color });
    at = Math.min(to, t.to);
  }
  if (at < to) out.push({ from: at, to });
  return out;
}
