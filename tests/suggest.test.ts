import { describe, expect, it } from "vitest";
import { emptyDoc, newNote, newPage, newVideo } from "../src/model";
import { clusters, near, suggest, tokens } from "../src/suggest";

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

it("junta itens soltos com o mesmo assunto, sem repetir item", () => {
  const pages = [1, 2, 3].map((i) => newPage(`https://receitas.com/${i}`, { title: `Prato ${"abc"[i - 1]}` }));
  const rest = [newNote({ text: "viagem para Recife" }), newNote({ text: "ligar para o banco" })];
  const out = clusters([...pages, ...rest]);
  expect(out).toHaveLength(1);
  expect(out[0].items).toEqual(pages);
});

it("perto disto: primeiro os do mesmo grupo", () => {
  const d = board(), a = d.items[0], far = newNote({ text: "longe", placed: true, x: 230, y: 300 }), close = newNote({ text: "perto", placed: true, x: 470, y: 60 });
  d.items.push(close, far);
  expect(near(d, a, 1)).toEqual([far]);
});
