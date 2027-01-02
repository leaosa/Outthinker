/**
 * Os passos do desfazer. Só o mais novo fica inteiro: cada um dos outros guarda apenas o trecho em que difere do
 * seguinte. Num quadro cheio, sessenta cópias inteiras ocupariam dezenas de megabytes.
 */
interface Patch { start: number; end: number; text: string }

/** O que trocar em `next` para voltar a `prev`. */
function differ(prev: string, next: string): Patch {
  const most = Math.min(prev.length, next.length);
  let start = 0, end = 0;
  while (start < most && prev.charCodeAt(start) === next.charCodeAt(start)) start++;
  while (end < most - start && prev.charCodeAt(prev.length - 1 - end) === next.charCodeAt(next.length - 1 - end)) end++;
  // Um `slice` sozinho manteria o texto inteiro preso na memória: passar pelo JSON faz uma cópia de verdade.
  return { start, end, text: JSON.parse(JSON.stringify(prev.slice(start, prev.length - end))) as string };
}
const apply = ({ start, end, text }: Patch, next: string) => next.slice(0, start) + text + next.slice(next.length - end);

export class History {
  private top: string | null = null;
  private older: Patch[] = [];
  constructor(private limit: number) {}

  get size() { return this.top === null ? 0 : this.older.length + 1; }
  /** Quantas letras estão guardadas ao todo. */
  get weight() { return (this.top?.length ?? 0) + this.older.reduce((n, p) => n + p.text.length, 0); }

  push(json: string) {
    if (this.top !== null) this.older.push(differ(this.top, json));
    this.top = json;
    if (this.size > this.limit) this.older.shift();
  }
  pop(): string | undefined {
    const json = this.top;
    if (json === null) return undefined;
    const last = this.older.pop();
    this.top = last ? apply(last, json) : null;
    return json;
  }
}
