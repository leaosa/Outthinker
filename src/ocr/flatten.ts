/**
 * Deixa o print como tinta preta em papel branco: modo escuro, balões e cartões coloridos viram fundo.
 *
 * Fundo é toda área grande de cor contínua. O que sobra (as letras) fica mais escuro quanto mais difere do fundo ao lado.
 */
export function flatten(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const n = w * h, region = new Int32Array(n), stack = new Int32Array(n), sizes: number[] = [0];
  const near = (a: number, b: number) => Math.abs(rgba[a * 4] - rgba[b * 4]) + Math.abs(rgba[a * 4 + 1] - rgba[b * 4 + 1]) + Math.abs(rgba[a * 4 + 2] - rgba[b * 4 + 2]) <= 8;
  for (let start = 0; start < n; start++) {
    if (region[start]) continue;
    const id = sizes.length;
    let top = 0, size = 0;
    region[start] = id;
    stack[top++] = start;
    while (top) {
      const p = stack[--top], x = p % w;
      size++;
      if (x > 0 && !region[p - 1] && near(p, p - 1)) region[stack[top++] = p - 1] = id;
      if (x < w - 1 && !region[p + 1] && near(p, p + 1)) region[stack[top++] = p + 1] = id;
      if (p >= w && !region[p - w] && near(p, p - w)) region[stack[top++] = p - w] = id;
      if (p < n - w && !region[p + w] && near(p, p + w)) region[stack[top++] = p + w] = id;
    }
    sizes.push(size);
  }
  const large = n / 1000, gray = new Uint8Array(n);
  let flat = 0;
  for (const s of sizes) if (s >= large) flat += s;
  // Foto de papel ou de paisagem: quase nada é liso, e o leitor se sai melhor com a imagem como ela é.
  if (flat < n * 0.45) {
    for (let p = 0, i = 0; p < n; p++, i += 4) gray[p] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    return gray;
  }
  /** A primeira área lisa andando `step` a partir de `p`, bem perto. Zero se não houver. */
  const beside = (p: number, step: number, room: number) => {
    for (let k = 1; k <= 4 && k <= room; k++) { const id = region[p + step * k]; if (sizes[id] >= large) return id; }
    return 0;
  };
  /** Entre dois fundos diferentes não há letra: é o contorno de um balão ou cartão. */
  const edge = (p: number, x: number, y: number) => {
    const l = beside(p, -1, x), r = beside(p, 1, w - 1 - x), t = beside(p, -w, y), b = beside(p, w, h - 1 - y);
    return (l && r && l !== r) || (t && b && t !== b);
  };
  for (let y = 0; y < h; y++) {
    let back = -1;
    for (let p = y * w; p < (y + 1) * w && back < 0; p++) if (sizes[region[p]] >= large) back = p;
    for (let p = y * w; p < (y + 1) * w; p++) {
      if (sizes[region[p]] >= large) { back = p; gray[p] = 255; continue; }
      if (edge(p, p - y * w, y)) { gray[p] = 255; continue; }
      const i = p * 4, b = back * 4;
      const diff = back < 0 ? 0 : Math.max(Math.abs(rgba[i] - rgba[b]), Math.abs(rgba[i + 1] - rgba[b + 1]), Math.abs(rgba[i + 2] - rgba[b + 2]));
      gray[p] = 255 - Math.min(255, diff * 1.6);
    }
  }
  return gray;
}
