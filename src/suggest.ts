/**
 * Sugestão de grupo, feita no próprio aparelho: compara as palavras, o canal e o site do item com o que já
 * está em cada grupo. Só sugere quando um grupo ganha com folga; quem decide é a pessoa.
 */
import { byGroup, fold, groupOf, titleOf, wordsOf, type Doc, type Group, type Item } from "./model";

const COMMON = new Set(("para como mais muito pela pelo pelas pelos esse essa isso este esta isto aquele aquela quando onde porque sobre entre " +
  "voce voces nosso nossa seus suas minha meus minhas tambem ainda depois antes todo toda todos todas cada fazer feito sendo sera foram " +
  "estao tudo nada algo aqui agora hoje novo nova melhor melhores video videos youtube http https www html with from this that your what when " +
  "have will into about they them then than just only over under best full official oficial episodio parte aula curso").split(" "));

const known = new Map<string, string[]>();

/** Palavras que dizem algo sobre o assunto, sem acento e sem plural. Guarda as respostas: a tela pergunta muito. */
export function tokens(text: string): string[] {
  let words = known.get(text);
  if (!words) {
    if (known.size > 5000) known.clear();
    known.set(text, (words = split(text)));
  }
  return words;
}

function split(text: string): string[] {
  const plain = fold(text.replace(/https?:\/\/\S+/g, " "));
  // Corta o plural simples, para "cores" e "cor", "sons" e "som" não ficarem tão longe.
  return [...new Set((plain.match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !COMMON.has(w) && !/^\d+$/.test(w)).map((w) => (w.length > 4 ? w.replace(/(?:e?s)$/, "") : w)))];
}
const channelOf = (o: Item) => (o.type === "video" ? fold(o.channel) : "");
const siteOf = (o: Item) => (o.type === "page" ? fold(o.site) : "");

export function suggest(doc: Doc, item: Item, members = byGroup(doc)): Group | null {
  const words = tokens(wordsOf(item));
  if (!doc.groups.length) return null;
  const about = doc.groups.map((g) => {
    const items = (members.get(g.id) ?? []).filter((o) => o.id !== item.id);
    return { g, name: new Set(tokens(g.name)), items, words: items.map((o) => new Set(tokens(wordsOf(o)))) };
  });
  const scores = about.map(({ g, name, items, words: theirs }) => {
    let score = 0;
    for (const w of words) {
      if (name.has(w)) score += 4;
      const here = theirs.filter((t) => t.has(w)).length;
      // Palavra que aparece em vários grupos não ajuda a separar.
      const groups = about.filter((a) => a.words.some((t) => t.has(w))).length;
      if (here) score += (2 + Math.min(2, here - 1)) / groups;
    }
    const share = (value: string, of: (o: Item) => string) => (value && items.some((o) => of(o) === value) ? 3 / about.filter((a) => a.items.some((o) => of(o) === value)).length : 0);
    return { g, score: score + share(channelOf(item), channelOf) + share(siteOf(item), siteOf) };
  }).sort((a, b) => b.score - a.score);
  const [first, second] = scores;
  return first.score >= 2 && first.score >= (second?.score ?? 0) * 1.4 ? first.g : null;
}

/** Junta itens sem grupo que têm assunto em comum. Devolve o nome e os itens de cada grupo novo. */
export function clusters(items: Item[], min = 3): { name: string; items: Item[] }[] {
  const left = new Set(items);
  const keys = new Map<string, { name: string; items: Item[] }>();
  const add = (key: string, name: string, o: Item) => {
    const k = keys.get(key) ?? { name, items: [] };
    k.items.push(o);
    keys.set(key, k);
  };
  for (const o of items) {
    if (o.type === "video" && o.channel) add(`c:${fold(o.channel)}`, o.channel, o);
    if (o.type === "page" && o.site) add(`s:${fold(o.site)}`, o.site, o);
    const original = wordsOf(o).match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    for (const w of tokens(wordsOf(o)).filter((t) => t.length > 3)) {
      const pretty = original.find((p) => tokens(p)[0] === w) ?? w;
      add(`w:${w}`, pretty[0].toUpperCase() + pretty.slice(1).toLowerCase(), o);
    }
  }
  const out: { name: string; items: Item[] }[] = [];
  for (;;) {
    const best = [...keys.values()].map((k) => ({ name: k.name, items: k.items.filter((o) => left.has(o)) })).filter((k) => k.items.length >= min).sort((a, b) => b.items.length - a.items.length)[0];
    if (!best) return out;
    best.items.forEach((o) => left.delete(o));
    out.push(best);
  }
}

/** Os mais próximos de um item: primeiro os do mesmo grupo, depois pela distância. */
export function near(doc: Doc, item: Item, n = 3): Item[] {
  const g = groupOf(doc, item)?.id;
  return doc.items.filter((o) => o.id !== item.id && o.placed && o.type !== "stroke" && titleOf(o))
    .map((o) => ({ o, d: Math.hypot(o.x - item.x, o.y - item.y) - (g && groupOf(doc, o)?.id === g ? 1e6 : 0) }))
    .sort((a, b) => a.d - b.d).slice(0, n).map((e) => e.o);
}
