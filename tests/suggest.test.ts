import { describe, expect, it } from "vitest";
import { emptyDoc, newNote, newPage, newVideo } from "../src/model";
import { readFileSync } from "node:fs";
import { read } from "../src/meaning";
import { categories, learnFooters, near, suggest, tokens, topicOf } from "../src/suggest";

const file = readFileSync("public/sentidos.bin");
read(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

function board() {
  const d = emptyDoc();
  d.groups.push({ id: "luz", name: "Cor e luz", color: "roxo", x: 0, y: 0, w: 460, h: 400 }, { id: "som", name: "Som", color: "verde", x: 600, y: 0, w: 460, h: 400 });
  d.items.push(
    newVideo("aaaaaaaaaaa", { title: "Paletas quentes no cinema", channel: "Oficina", placed: true, x: 20, y: 60 }),
    newVideo("bbbbbbbbbbb", { title: "Gravar vozes com microfone", channel: "Estúdio Aberto", placed: true, x: 620, y: 60 }),
  );
  return d;
}

describe("sugestão de grupo", () => {
  it("usa as palavras do conteúdo, o nome do grupo e o canal", () => {
    const d = board();
    expect(suggest(d, newNote({ text: "comprar um microfone para as vozes" }))?.id).toBe("som");
    expect(suggest(d, newNote({ text: "a luz da manhã" }))?.id).toBe("luz");
    expect(suggest(d, newVideo("ccccccccccc", { title: "Bastidores", channel: "Oficina" }))?.id).toBe("luz");
  });
  it("fica quieta quando não há nada em comum ou não há grupos", () => {
    expect(suggest(board(), newNote({ text: "pagar o aluguel" }))).toBeNull();
    expect(suggest(emptyDoc(), newNote({ text: "luz" }))).toBeNull();
  });
  it("ignora acento, plural e palavras comuns", () => {
    expect(tokens("Os vídeos sobre Câmeras")).toEqual(tokens("camera"));
  });
});

describe("assunto", () => {
  it.each([
    ["Pintando uma paisagem com aquarela", "Arte"], ["Watercolor landscape for beginners", "Arte"], ["Os 12 princípios da animação", "Animação"],
    ["Aprenda violão em 10 minutos", "Música"], ["Beethoven Symphony No. 9", "Música"], ["Bolo de cenoura fofinho", "Receitas"],
    ["Nietzsche explained", "Cultura"], ["10 dias mochilando pela Patagônia", "Vida e viagem"], ["Rust ownership explained", "Tecnologia"],
  ])("%s: %s", (title, topic) => expect(topicOf(newVideo("aaaaaaaaaaa", { title }))).toBe(topic));

  it("notas e páginas também", () => {
    expect(topicOf(newNote({ text: "treinar hachura e perspectiva" }))).toBe("Arte");
    expect(topicOf(newPage("https://github.com/x/y", { title: "x/y" }))).toBe("Tecnologia");
  });
  it("a descrição decide quando o título não diz nada", () => {
    const v = newVideo("aaaaaaaaaaa", { title: "Episódio 12" });
    expect(topicOf(v)).toBeNull();
    v.about = "Receita de massa fresca com molho de tomate";
    expect(topicOf(v)).toBe("Receitas");
  });
  it("lê a descrição até o fim, sem os créditos do canal", () => {
    const v = newVideo("aaaaaaaaaaa", { title: "Episódio 12", about: `${"Oi, tudo bem?\n".repeat(200)}Música: Rock Piano Jazz\nMeu curso de guitarra: https://exemplo.com\n12:30 Pintando o céu com aquarela` });
    expect(topicOf(v)).toBe("Arte");
  });
  it("a frase que se repete em vários vídeos é rodapé, não assunto", () => {
    const videos = ["a", "b"].map((c) => newVideo(c.repeat(11), { title: `Episódio ${c}`, about: "Conheça nossa loja de violões e pianos." }));
    expect(topicOf(videos[0])).toBe("Música");
    learnFooters(videos);
    expect(topicOf(videos[0])).toBeNull();
    learnFooters([]);
  });
  it("uma descrição enorme de outro assunto não derruba um título claro", () => {
    const v = newVideo("aaaaaaaaaaa", { title: "Watercolor painting tutorial", about: "travel hotel airport beach mountain camping hiking backpack passport island ".repeat(20) });
    expect(topicOf(v)).toBe("Arte");
  });
});

it("palavra parecida com o nome do grupo já basta para sugerir", () => {
  const d = board();
  d.groups[0].name = "Pintura";
  expect(suggest(d, newNote({ text: "testar aquarela" }))?.id).toBe("luz");
});

describe("categorias", () => {
  const video = (title: string, channel = "") => newVideo(title.padEnd(11), { title, channel });
  const names = (list: ReturnType<typeof categories>) => list.map((c) => [c.name, c.items.length]);
  it("junta por assunto, e o que sobra por canal ou tipo, sem perder nem repetir item", () => {
    const items = [
      video("Desenhar rostos"), video("Oil painting process"), video("Escultura em argila"), video("Receita de pão"), video("Easy pasta recipe"), video("Bolo simples"),
      video("Zxq um", "Canal X"), video("Zxq dois", "Canal X"), video("Zxq três", "Canal X"), newNote({ text: "ok" }), newNote({ text: "hmm" }),
    ];
    const out = categories(items);
    expect(names(out)).toEqual([["Arte", 3], ["Receitas", 3], ["Canal X", 3], ["Anotações", 2]]);
    expect(new Set(out.flatMap((c) => c.items)).size).toBe(items.length);
  });
  it("aproveita a categoria que já existe, mesmo para um item só; sozinho não cria uma nova", () => {
    expect(categories([video("Oil painting process")])).toEqual([]);
    expect(names(categories([video("Oil painting process")], ["Arte"]))).toEqual([["Arte", 1]]);
  });
});

it("perto disto: primeiro os do mesmo grupo", () => {
  const d = board(), a = d.items[0], far = newNote({ text: "longe", placed: true, x: 230, y: 300 }), close = newNote({ text: "perto", placed: true, x: 470, y: 60 });
  d.items.push(close, far);
  expect(near(d, a, 1)).toEqual([far]);
});
