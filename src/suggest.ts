/**
 * Sugestão de grupo, feita no próprio aparelho: compara as palavras, o canal e o site do item com o que já
 * está em cada grupo. Só sugere quando um grupo ganha com folga; quem decide é a pessoa.
 */
import { byGroup, fold, groupOf, hostOf, titleOf, wordsOf, type Doc, type Group, type Item, type Pin } from "./model";
import { version } from "./meaning";
import { TOPICS, topicFinder } from "./topics";

/** Palavras que aparecem em qualquer assunto. */
const COMMON = new Set((
  "about after agora ainda algo all also and ano anos antes any aos apenas aquela aquele aqui are assim ate aula back because " +
  "been before being bem best bom but cada can cidade coisa com como could curso das day depois deus dia did dois don't dos ela " +
  "ele eles entao entre episodio era essa esse esta estao este estou even faz fazer feito first foi for foram from full get " +
  "going good got grande had has have her here him his hoje how html http https i'm into isso isto it's its just know like made " +
  "mais make mas may melhor melhores mesmo meu meus mim minha minhas more most much muito nada nao nas need nem new nos nossa " +
  "nosso not nova novo now nunca off official oficial onde one only other our out outros over para parte pela pelas pelo pelos " +
  "people pessoas pode por porque qual quando que quem quer quero really right said sao see sei sem sempre sendo ser sera seu " +
  "seus she should sobre some sou still sua suas take tambem tao tem tempo tenho ter than that the their them then there these " +
  "they think this time toda todas todo todos too tudo two uma under vai ver very vez video videos voce voces vou want was way " +
  "well were what when where which who why will with would www year years you your youtube"
).split(" "));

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

const stem = (w: string) => (w.length > 4 ? w.replace(/(?:e?s)$/, "") : w);
/** Expressões que enganam: "ao vivo" não é vida, "melhores momentos" não é família. */
const PHRASES = /\b(?:ao vivo|melhores momentos|behind the scenes|(?:of )?all time|passo a passo|part[e]? \d+)\b/g;
const wordsIn = (text: string) => (fold(text.replace(/https?:\/\/\S+/g, " ")).replace(PHRASES, " ").replace(/\bstop[ -]motion\b/g, "stopmotion").match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !COMMON.has(w) && !/^\d+$/.test(w));
function split(text: string): string[] {
  // Corta o plural simples, para "cores" e "cor", "sons" e "som" não ficarem tão longe.
  return [...new Set(wordsIn(text).map(stem))];
}
const channelOf = (o: Item) => (o.type === "video" ? fold(o.channel) : "");
const siteOf = (o: Item) => (o.type === "page" ? fold(o.site) : "");

export function suggest(doc: Doc, item: Item, members = byGroup(doc)): Group | null {
  const words = tokens(wordsOf(item)), topic = topicOf(item);
  // "Vídeos" ou "Páginas" junta de tudo: as palavras de lá não dizem nada.
  const groups = doc.groups.filter((g) => !isKindGroup(g));
  if (!groups.length) return null;
  const about = groups.map((g) => {
    const items = (members.get(g.id) ?? []).filter((o) => o.id !== item.id);
    return { g, name: new Set(tokens(g.name)), items, words: items.map((o) => new Set(tokens(wordsOf(o)))) };
  });
  const scores = about.map(({ g, name, items, words: theirs }) => {
    // "Pintura" ou "Aquarelas" também servem para o que é de Arte.
    let score = !topic ? 0 : fold(g.name) === fold(topic) ? 4 + Math.min(4, topicsOf(item)[0].score / 3) : findTopics([{ text: g.name, weight: 3 }])[0]?.name === topic ? 3 : 0;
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

const findTopics = topicFinder((text) => wordsIn(text).map((word) => ({ word, stem: stem(word) })));
const cache = new WeakMap<Item, { key: string; topics: ReturnType<typeof findTopics> }>();
/** O máximo que uma descrição soma: longa como for, ela completa o título, não passa por cima dele. */
const ABOUT = 9;
/** Frases que falam do canal, e não do vídeo: links, redes sociais, patrocínio, pedidos de like, equipamento e créditos. */
const OFF = new RegExp([
  "https?:|www\\.|@|instagram|tiktok|patreon|apoia\\.?se|cupom|patroc|sponsor|affiliate|afiliad|copyright|direitos autorais",
  "\\b(?:inscrev\\w*|inscrit\\w*|subscri\\w*|likes?|curt(?:a|ir) o|compartilh\\w*|share|coment[ae]\\w*|comments?|membros?|members?|siga|follow|sininho|notifica\\w*|newsletter)\\b",
  "\\b(?:canal|channel|v[ií]deos? novos?|new videos?|(?:thanks|thank you) for watching|obrigad[oa] por assistir|(?:v[ií]deo|video) de hoje|espero que)\\b",
  "^\\W*(?:m[uú]sicas?|music|trilhas?|soundtrack|songs?|c[aâ]mera|lente|lens|gear|equipamentos?|equipment|edi[cç][aã]o|edited|editor|contato|contact|business)\\b[^:]{0,30}(?::| by | por )",
].join("|"), "i");
const sentences = (about: string) => about.split(/\n|(?<=[.!?])\s+/).map((l) => l.trim()).filter(Boolean);
let repeated = new Set<string>(), learned = 0;
/** A mesma frase em vários vídeos é o rodapé do canal: não diz nada sobre nenhum deles. */
export function learnFooters(items: Item[]) {
  const seen = new Set<string>(), again = new Set<string>();
  for (const o of items) if (o.type === "video" && o.about) for (const l of new Set(sentences(o.about))) (seen.has(l) ? again : seen).add(l);
  if (again.size === repeated.size && [...again].every((l) => repeated.has(l))) return;
  repeated = again;
  learned++;
}
export const gist = (about = "") => sentences(about).filter((l) => !repeated.has(l) && !OFF.test(l)).join("\n").replace(/\b\d{1,2}(?::\d{2}){1,2}\b/g, " ");

/** Assuntos prováveis de um item. O título e o que a pessoa escreveu valem mais que o canal, e o canal mais que a descrição. */
export function topicsOf(o: Item) {
  const key = `${version}|${learned}|${wordsOf(o)}|${o.type === "video" ? `${o.about ?? ""}|${o.genre ?? ""}` : ""}`, old = cache.get(o);
  if (old?.key === key) return old.topics;
  const topics = o.type === "video" ? findTopics([{ text: `${o.title} ${o.why}`, weight: 3 }, { text: o.channel, weight: 2 }, { text: `${o.moments.map((m) => m.label).join("\n")}\n${gist(o.about)}`, weight: 1, limit: ABOUT }], "", o.genre)
    : o.type === "page" ? findTopics([{ text: `${o.title} ${o.why}`, weight: 3 }, { text: o.desc, weight: 1 }], hostOf(o.url))
    : findTopics([{ text: wordsOf(o), weight: 2 }]);
  cache.set(o, { key, topics });
  return topics;
}
/** Pontos para o app confiar num assunto, e para formar categoria com um par só. */
export const LIKELY = 2, SURE = 6;
export const topicOf = (o: Item): string | null => { const [a] = topicsOf(o); return a && a.score >= LIKELY ? a.name : null; };

/** Para o que não tem assunto claro: agrupa pelo tipo. */
const KINDS: Partial<Record<Item["type"], string>> = { video: "Outros vídeos", page: "Outras páginas", note: "Anotações", text: "Anotações", image: "Imagens" };
/** Nome que o próprio app deu a um grupo. */
export const isOwnName = (name: string) => Object.values(KINDS).includes(name) || TOPICS.some((t) => t.name === name);
export const isKindGroup = (g: Pick<Group, "name">) => Object.values(KINDS).includes(g.name);

export interface Category { name: string; items: Item[] }

/**
 * Separa itens sem grupo em categorias, da pista mais clara para a mais fraca:
 *
 * 1. o assunto, pelas palavras conhecidas (topics.ts);
 * 2. a companhia: mesmo canal ou site de quem já tem categoria, ou palavras raras em comum;
 * 3. um assunto próprio do quadro: canal, site ou palavra que se repete e o app não conhecia;
 * 4. o tipo, para nada ficar perdido.
 *
 * Uma categoria nova precisa de dois itens. `existing` são os grupos do quadro, que aceitam um só.
 */
export function categories(items: Item[], existing: string[] = []): Category[] {
  const all = items.filter((o): o is Pin => o.type !== "stroke"), left = new Set<Item>(all), out = new Map<string, Category>();
  const have = new Set(existing.map(fold));
  const put = (name: string, list: Item[]) => {
    const c = out.get(name) ?? { name, items: [] };
    for (const o of list) if (left.delete(o)) c.items.push(o);
    out.set(name, c);
  };
  const open = (name: string) => out.has(name) || have.has(fold(name));

  /** Num quadro grande, um par de cartões ainda não é uma categoria. */
  const least = (small: number) => small + (all.length > 20 ? 1 : 0);

  // 1. Assunto. Quem ficaria sozinho tenta o segundo assunto mais provável, se já houver gente lá.
  const first = new Map<string, Item[]>();
  for (const o of all) { const t = topicOf(o); if (t) first.set(t, [...(first.get(t) ?? []), o]); }
  for (const [name, list] of first) if (list.length >= least(2) || (list.length > 1 && list.every((o) => topicsOf(o)[0].score >= SURE)) || have.has(fold(name))) put(name, list);
  for (const o of [...left]) { const t = topicsOf(o).find((t) => open(t.name)); if (t) put(t.name, [o]); }

  // 2. Companhia. Uma palavra vale mais quanto menos cartões a usam.
  const bag = new Map(all.map((o) => [o, new Set(tokens(`${wordsOf(o)} ${o.type === "video" ? gist(o.about).slice(0, 400) : ""}`))]));
  const uses = new Map<string, number>();
  for (const words of bag.values()) for (const w of words) uses.set(w, (uses.get(w) ?? 0) + 1);
  const home = (o: Pin) => (o.type === "video" ? fold(o.channel) : o.type === "page" ? fold(o.site) : "");
  for (const o of [...left] as Pin[]) {
    const votes = new Map<string, number>();
    for (const c of out.values()) {
      let score = 0;
      for (const p of c.items as Pin[]) {
        if (home(o) && home(o) === home(p)) score += 3;
        for (const w of bag.get(o)!) if (w.length > 3 && bag.get(p)!.has(w)) score += 2 / (uses.get(w)! - 1);
      }
      votes.set(c.name, score);
    }
    const [a, b] = [...votes].sort((x, y) => y[1] - x[1]);
    if (a && a[1] >= 1.5 && a[1] >= (b?.[1] ?? 0) * 1.5) put(a[0], [o]);
  }

  // 3. Assuntos próprios deste quadro.
  const own = (min: number, keysOf: (o: Item) => [key: string, name: string][]) => {
    const keys = new Map<string, Category>();
    for (const o of left) for (const [key, name] of keysOf(o)) {
      const c = keys.get(key) ?? { name, items: [] };
      c.items.push(o);
      keys.set(key, c);
    }
    for (;;) {
      let best: Category | null = null;
      for (const c of keys.values()) {
        c.items = c.items.filter((o) => left.has(o));
        if (c.items.length >= (have.has(fold(c.name)) ? 1 : min) && c.items.length > (best?.items.length ?? 0)) best = c;
      }
      if (!best) return;
      put(best.name, best.items);
      best.items = [];
    }
  };
  const min = all.length > 8 ? least(3) : 2;
  own(min, (o) => (o.type === "video" && o.channel ? [[fold(o.channel), o.channel]] : o.type === "page" && o.title && o.site ? [[fold(o.site), o.site]] : []));
  own(min, (o) => {
    const original = wordsOf(o).match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    return tokens(wordsOf(o)).filter((t) => t.length > 4).map((w) => {
      const pretty = original.find((p) => tokens(p)[0] === w) ?? w;
      return [w, pretty[0].toUpperCase() + pretty.slice(1).toLowerCase()];
    });
  });

  // 4. Tipo.
  own(2, (o) => { const k = KINDS[o.type]; return k ? [[k, k]] : []; });
  return [...out.values()].sort((a, b) => Number(isKindGroup(a)) - Number(isKindGroup(b)) || b.items.length - a.items.length);
}

/** Os mais próximos de um item: primeiro os do mesmo grupo, depois pela distância. */
export function near(doc: Doc, item: Item, n = 3): Item[] {
  const g = groupOf(doc, item)?.id;
  return doc.items.filter((o) => o.id !== item.id && o.placed && o.type !== "stroke" && titleOf(o))
    .map((o) => ({ o, d: Math.hypot(o.x - item.x, o.y - item.y) - (g && groupOf(doc, o)?.id === g ? 1e6 : 0) }))
    .sort((a, b) => a.d - b.d).slice(0, n).map((e) => e.o);
}
