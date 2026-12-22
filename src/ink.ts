/** Traços: a forma de cada pincel e o desenho em SVG. */
import { getStroke } from "perfect-freehand";
import type { Brush, Ink, Stroke } from "./model";

const NS = "http://www.w3.org/2000/svg";
const BRUSHES: Record<Brush, { scale: number; thinning: number; flat: boolean; opacity: number }> = {
  caneta: { scale: 1, thinning: 0.5, flat: false, opacity: 1 },
  marcador: { scale: 1.6, thinning: 0, flat: false, opacity: 1 },
  "marca-texto": { scale: 4, thinning: 0, flat: true, opacity: 0.45 },
};

export function inkPath({ points, size, brush }: Ink): string {
  const b = BRUSHES[brush] ?? BRUSHES.caneta;
  const o = getStroke(points, {
    size: size * b.scale, thinning: b.thinning, smoothing: 0.5, streamline: 0.5,
    simulatePressure: b.thinning > 0 && points.every((p) => p[2] === 0.5), start: { cap: !b.flat }, end: { cap: !b.flat },
  });
  if (!o.length) return "";
  return `M${o.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
}

export function svg(className: string): SVGSVGElement {
  const node = document.createElementNS(NS, "svg");
  node.setAttribute("class", className);
  return node;
}

export function inkNode(ink: Ink): SVGPathElement {
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", inkPath(ink));
  path.setAttribute("fill", ink.color);
  if (ink.brush === "marca-texto") path.setAttribute("class", "highlight");
  return path;
}

export function strokeNode(s: Stroke): SVGSVGElement {
  const node = svg("ink");
  node.setAttribute("viewBox", `0 0 ${s.bw} ${s.bh}`);
  node.append(...s.paths.map(inkNode));
  if (s.paths.every((p) => p.brush === "marca-texto")) node.classList.add("under");
  return node;
}
