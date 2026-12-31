/** Ícones do app, todos no mesmo traço. */
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  select: svg('<path d="M5 3l14 7-6.5 2L10 19z"/>'),
  move: svg('<path d="M12 3v18M3 12h18M9.500 5.500L12 3l2.500 2.500M9.500 18.500L12 21l2.500-2.500M5.500 9.500L3 12l2.500 2.500M18.500 9.500L21 12l-2.500 2.500"/>'),
  draw: svg('<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>'),
  undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>'),
  redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>'),
  link: svg('<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>'),
  keyboard: svg('<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>'),
  group: svg('<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 3"/>'),
  note: svg('<path d="M5 4h14v10l-5 6H5zM14 20v-6h5"/>'),
  play: svg('<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>'),
  panel: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>'),
  import: svg('<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 20h14"/>'),
  back: svg('<path d="M15 6l-6 6 6 6"/>'),
  tidy: svg('<rect x="3.500" y="3.500" width="7.500" height="10" rx="1.500"/><rect x="3.500" y="16.500" width="7.500" height="4" rx="1.500"/><rect x="14" y="3.500" width="6.500" height="5" rx="1.500"/><rect x="14" y="11.500" width="6.500" height="9" rx="1.500"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  boards: svg('<rect x="3.500" y="8" width="17" height="12.500" rx="2.500"/><path d="M6 5.500h12M8.500 3h7"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  fit: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  cards: svg('<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>'),
  text: svg('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'),
  image: svg('<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><path d="M4 16l5-5 4 4 2.500-2.500L20 17"/><circle cx="15.500" cy="9.500" r="1.200"/>'),
  search: svg('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>'),
  zoomOut: svg('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4M8.500 11h5"/>'),
  zoomIn: svg('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4M8.500 11h5M11 8.500v5"/>'),
  dots: svg('<g fill="currentColor" stroke="none"><circle cx="6" cy="6" r="1.600"/><circle cx="12" cy="6" r="1.600"/><circle cx="18" cy="6" r="1.600"/><circle cx="6" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18" cy="12" r="1.600"/><circle cx="6" cy="18" r="1.600"/><circle cx="12" cy="18" r="1.600"/><circle cx="18" cy="18" r="1.600"/></g>'),
  lines: svg('<path d="M4 4h16v16H4zM4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16"/>'),
  magnet: svg('<path d="M6 3h4v8a2 2 0 004 0V3h4v8a6 6 0 01-12 0z"/><path d="M6 7h4M14 7h4"/>'),
  pen: svg('<path d="M12 3l5 7-5 11-5-11z"/><path d="M12 10v4"/>'),
  marker: svg('<path d="M14 5l5 5-7 7H7v-5z"/><path d="M7 17l-3 3"/>'),
  highlighter: svg('<path d="M9 14l8-8 3 3-8 8"/><path d="M9 14l-1 4 4-1"/><path d="M3 21h9" stroke-width="3" opacity=".45"/>'),
  hand: svg('<path d="M4 17c2-6 4-9 5-9s-1 7 1 7 3-6 5-6-1 5 1 5 2-2 4-3"/>'),
  normal: svg('<path d="M5 19l5-14 5 14M7 14h6"/><path d="M17 19v-6m0 2a2 2 0 102 2"/>'),
  code: svg('<path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/>'),
  wrap: svg('<path d="M4 6h16M4 12h13a3 3 0 010 6h-4"/><path d="M15 15.500L12.500 18l2.500 2.500M4 18h4"/>'),
  crop: svg('<path d="M7 2.500v14.500h14.500M2.500 7H17v14.500"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2.500"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>'),
  front: svg('<rect x="8" y="8" width="12" height="12" rx="2" fill="currentColor" fill-opacity=".25"/><path d="M4 16V6a2 2 0 012-2h10"/>'),
  behind: svg('<rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor" fill-opacity=".25"/><path d="M8 20h10a2 2 0 002-2V8"/>'),
  pause: svg('<g fill="currentColor" stroke="none"><rect x="6" y="5" width="4" height="14" rx="1.200"/><rect x="14" y="5" width="4" height="14" rx="1.200"/></g>'),
  spark: svg('<path d="M12 4l1.800 6.200L20 12l-6.200 1.800L12 20l-1.800-6.200L4 12l6.200-1.800z"/>'),
  down: svg('<path d="M6 9l6 6 6-6"/>'),
  fold: svg('<path d="M7 4l5 5 5-5M7 20l5-5 5 5"/>'),
  unfold: svg('<path d="M7 9l5-5 5 5M7 15l5 5 5-5"/>'),
  check: svg('<path d="M5 12.500l4.500 4.500L19 7.500"/>'),
  newBoard: svg('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>'),
  open: svg('<path d="M3 7V5h6l2 2h8v3"/><path d="M3 7v12h15l3-9H7l-4 9"/>'),
  saveAs: svg('<path d="M5 3h11l3 3v5"/><path d="M8 3v5h7V3M11 21H5V3"/><path d="M14 21l1-3 5-5 2 2-5 5z"/>'),
  turn: svg('<rect x="4" y="11" width="10" height="9" rx="2"/><path d="M10 5h5a5 5 0 015 5v3"/><path d="M17 10.500l3 3 2.500-3M12.500 2.500L10 5l2.500 2.500"/>'),
  reload: svg('<path d="M20 12a8 8 0 11-2.300-5.700"/><path d="M20 4v5h-5"/>'),
  window: svg('<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/><path d="M3.500 9h17M6.500 6.800h.01M9 6.800h.01"/>'),
  flag: svg('<path d="M6 21V4h12l-3 4.500 3 4.500H6"/>'),
  scan: svg('<path d="M4 8V5.500A1.500 1.500 0 015.500 4H8M16 4h2.500A1.500 1.500 0 0120 5.500V8M20 16v2.500a1.500 1.500 0 01-1.500 1.500H16M8 20H5.500A1.500 1.500 0 014 18.500V16M8 9.500h8M8 13h8M8 16.500h4"/>'),
  edit: svg('<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>'),
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = "icon";
  el.innerHTML = ICONS[name]; // SVG fixo do próprio app, nunca conteúdo externo
  return el;
}
