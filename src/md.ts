/** Markdown simples na tela: títulos, negrito, listas, tarefas, citações e código. Texto entra sempre como texto, nunca como HTML. */
import { Lexer, type Token, type Tokens } from "marked";
import { el } from "./dom";
import { pieces, type Tint } from "./tint";

/** Tira os códigos (&amp; etc.) que o leitor de Markdown deixa. */
const decode = (s: string) => new DOMParser().parseFromString(s, "text/html").documentElement.textContent ?? s;
const plain = (s: string) => (/&[#\w]+;/.test(s) ? decode(s) : s);

/** As linhas em branco que a pessoa deixou: o Markdown juntaria todas. */
const breaks = (raw: string) => (/\s*$/.exec(raw)![0].match(/\n/g)?.length ?? 0);
const blanks = (count: number) => Array.from({ length: Math.max(0, count) }, () => el("div", "blank"));

/** `toggle` recebe o número da tarefa clicada (0 é a primeira). `tints` são os trechos com cor própria, em posições de `md`. */
export function markdown(md: string, toggle?: (index: number) => void, tints: Tint[] = []): HTMLElement {
  let tasks = 0, at = 0;
  const source = md.replace(/\r\n/g, "\n");
  /** Anda pelo texto original junto com o desenho, para saber de onde veio cada letra. */
  const within = <T>(raw: string, draw: () => T): T => {
    const from = tints.length ? source.indexOf(raw, at) : -1;
    if (from >= 0) at = from;
    const out = draw();
    if (from >= 0) at = from + raw.length;
    return out;
  };
  /** Letras do texto original, cada trecho na sua cor. */
  const letters = (raw: string, shown = plain(raw)): Node[] => {
    const from = tints.length ? source.indexOf(raw, at) : -1;
    if (from < 0) return [document.createTextNode(shown)];
    at = from + raw.length;
    const cut = pieces(tints, from, at);
    return cut.map((p) => {
      const text = cut.length === 1 ? shown : plain(source.slice(p.from, p.to));
      if (!p.color) return document.createTextNode(text);
      const span = el("span", "", text);
      span.style.color = p.color;
      return span;
    });
  };
  const inline = (tokens: Token[] = []): Node[] => tokens.flatMap((t) => within(t.raw, (): Node[] => {
    switch (t.type) {
      case "strong": return [el("strong", "", ...inline(t.tokens))];
      case "em": return [el("em", "", ...inline(t.tokens))];
      case "del": return [el("s", "", ...inline(t.tokens))];
      case "codespan": return [el("code", "", ...letters(t.text))];
      case "br": return [el("br")];
      case "link": {
        if (!/^https?:/i.test(t.href)) return inline(t.tokens);
        const a = el("span", "link", ...inline(t.tokens));
        a.dataset.href = t.href;
        a.title = `Ctrl+clique para abrir: ${t.href}`;
        return [a];
      }
      case "checkbox": return [];
      case "text": case "escape": return "tokens" in t && t.tokens ? inline(t.tokens) : letters(t.raw, plain((t as Tokens.Text).text));
      default: return letters(t.raw);
    }
  }));
  const block = (tokens: Token[]): Node[] => {
    let gap = 0;
    return tokens.flatMap((t, i) => {
      if (t.type === "space") { gap += breaks(t.raw); return []; }
      const before = i ? blanks(gap - 1) : [];
      gap = breaks(t.raw);
      return [...before, ...one(t)];
    });
  };
  const one = (t: Token): Node[] => within(t.raw, (): Node[] => {
    switch (t.type) {
      case "checkbox": return [];
      case "heading": return [el((["h3", "h4", "h5"] as const)[Math.min(2, t.depth - 1)], "", ...inline(t.tokens))];
      case "paragraph": return [el("p", "", ...inline(t.tokens))];
      case "text": return [el("span", "", ...inline(t.tokens ?? [t]))];
      case "blockquote": return [el("blockquote", "", ...block(t.tokens ?? []))];
      case "code": return [el("pre", "", ...letters((t as Tokens.Code).text, (t as Tokens.Code).text))];
      case "hr": return [el("hr")];
      case "list": {
        const l = t as Tokens.List, node = el(l.ordered ? "ol" : "ul");
        if (l.ordered && typeof l.start === "number") (node as HTMLOListElement).start = l.start;
        node.append(...l.items.map((item, i) => within(item.raw, () => {
          // O número ou o traço da lista não é texto.
          at += /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])[ \t]+/.exec(source.slice(at, at + 200))?.[0].length ?? 0;
          const li = el("li", item.task ? "task" : "");
          if (item.task) {
            const n = tasks++, box = el("input");
            box.type = "checkbox";
            box.checked = !!item.checked;
            box.disabled = !toggle;
            box.setAttribute("aria-label", "Feito");
            box.addEventListener("change", () => toggle?.(n));
            li.append(box);
            if (item.checked) li.classList.add("done");
          }
          const body = el("div", "", ...block(item.tokens));
          li.append(body);
          if (i < l.items.length - 1) body.append(...blanks(breaks(item.raw) - 1));
          return li;
        })));
        return [node];
      }
      default: return [el("p", "", ...letters(t.raw))];
    }
  });
  return el("div", "md", ...block(new Lexer({ gfm: true, breaks: true }).lex(source)));
}

/** Marca ou desmarca a tarefa de número `index` no texto. */
export function toggleTask(md: string, index: number): string {
  let n = -1, fence = "";
  return md.split("\n").map((line) => {
    // Dentro de um bloco de código, "[ ]" é só texto.
    const mark = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) { fence = fence ? "" : mark; return line; }
    if (fence) return line;
    return line.replace(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/, (all, a, x, b) => (++n === index ? a + (x === " " ? "x" : " ") + b : all));
  }).join("\n");
}
