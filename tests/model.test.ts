import { describe, expect, it } from "vitest";
import { checkDoc, clock, CARD_W, dayLabel, emptyDoc, FORMAT, FORMAT_VERSION, freeSpot, groupOf, heightOf, isFree, matches, membersOf, newNote, newPage, newPicture, newStroke, newVideo, parseDoc, placeInGroup, readTakeout, removeAll, restore, titleOf, toggleFold, wordsOf } from "../src/model";
import { tidyInside } from "../src/tidy";

const group = (id: string, x = 0, y = 0, w = 460, h = 300) => ({ id, name: id, color: "roxo", x, y, w, h });

describe("arquivo", () => {
  it("vai e volta sem perder campos que esta versão não conhece", () => {
    const d = { ...emptyDoc(), futuro: { a: 1 } };
    d.items.push({ ...newNote({ text: "oi" }), brilho: 3 } as never);
    expect(parseDoc(JSON.stringify(d))).toEqual(d);
  });
  it("recusa o que não é quadro, o que está danificado e o que é de versão mais nova", () => {
    expect(() => checkDoc({ a: 1 })).toThrow("não é um quadro");
    expect(() => checkDoc(null)).toThrow("não é um quadro");
    expect(() => checkDoc({ ...emptyDoc(), items: 3 })).toThrow("danificado");
    expect(() => checkDoc({ ...emptyDoc(), formatVersion: 99 })).toThrow("versão mais nova");
  });
});

describe("grupos", () => {
  it("o item pertence ao grupo onde está; com sobreposição vale o menor", () => {
    const d = emptyDoc(), note = newNote({ x: 120, y: 120, placed: true });
    d.groups.push(group("grande", 0, 0, 900, 900), group("pequeno", 100, 100, 300, 300));
    d.items.push(note);
    expect(groupOf(d, note)?.id).toBe("pequeno");
    expect(membersOf(d, d.groups[0])).toEqual([]);
    note.placed = false;
    expect(groupOf(d, note)).toBeNull();
  });
  it("pôr no grupo e arrumar não sobrepõe nada e faz o grupo crescer", () => {
    const d = emptyDoc();
    d.groups.push(group("g"));
    for (let i = 0; i < 9; i++) { const v = newVideo("aaaaaaaaaa" + i, { title: `Vídeo ${i}` }); d.items.push(v); placeInGroup(d, v, d.groups[0]); }
    tidyInside(d, heightOf);
    const all = membersOf(d, d.groups[0]);
    expect(all).toHaveLength(9);
    for (const a of all) {
      expect(a.y + heightOf(a)).toBeLessThanOrEqual(d.groups[0].y + d.groups[0].h);
      for (const b of all) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + heightOf(a) <= b.y || b.y + heightOf(b) <= a.y).toBe(true);
    }
  });
  it("apagar um grupo leva tudo dentro dele, até o que está num grupo interno minimizado, e só isso", () => {
    const d = emptyDoc(), at = (x: number, y: number, more = {}) => newNote({ x, y, placed: true, ...more });
    d.groups.push(group("fora", 0, 0, 900, 900), group("dentro", 300, 300, 400, 400), group("outro", 2000, 0));
    const loose = at(1200, 0), other = at(2020, 60), inbox = newNote({ x: 10, y: 60 });
    const line = { ...newStroke([{ points: [[320, 400, 0.5], [360, 440, 0.5]], color: "#000", size: 4, brush: "caneta" }]), placed: true };
    d.items.push(at(10, 60), at(310, 360), line, loose, other, inbox);
    toggleFold(d, d.groups[1]);
    expect(removeAll(d, ["fora"])).toHaveLength(5);
    expect(d.groups.map((g) => g.id)).toEqual(["outro"]);
    expect(d.items).toEqual([loose, other, inbox]);
  });
  it("a lixeira devolve o grupo com tudo dentro, com os cartões nos mesmos grupos", () => {
    const d = emptyDoc(), at = (x: number, y: number) => newNote({ x, y, placed: true });
    d.groups.push(group("fora", 0, 0, 480, 600), group("dentro", 17, 200, 440, 300));
    const [a, b] = [at(17, 60), at(34, 260)];
    d.items.push(a, b);
    removeAll(d, ["fora", a.id]);
    expect(d.trash).toHaveLength(1);
    const back = parseDoc(JSON.stringify(d));
    // Outro grupo ocupou o lugar: o que volta não cai em cima dele nem se mistura.
    back.groups.push(group("novo", 0, 0, 480, 600));
    restore(back, back.trash![0].id);
    tidyInside(back, heightOf);
    expect(back.trash).toEqual([]);
    const home = (id: string) => groupOf(back, [...back.groups, ...back.items].find((n) => n.id === id)!)?.id;
    expect([home("fora"), home("dentro"), home(a.id), home(b.id)]).toEqual([undefined, "fora", "fora", "dentro"]);
    expect(membersOf(back, back.groups.find((g) => g.id === "novo")!)).toEqual([]);
  });
  it("um cartão volta para o grupo dele; sem o grupo, volta solto", () => {
    const d = emptyDoc(), note = newNote({ x: 20, y: 60, placed: true }), wait = newNote();
    d.groups.push(group("g"));
    d.items.push(note, wait);
    removeAll(d, [note.id]);
    removeAll(d, [wait.id]);
    const other = structuredClone(d);
    Object.assign(d.groups[0], { x: 3000, y: 900 });
    for (const t of [...d.trash!]) restore(d, t.id);
    tidyInside(d, heightOf);
    expect(groupOf(d, d.items.find((o) => o.id === note.id)!)?.id).toBe("g");
    expect(d.items.find((o) => o.id === wait.id)!.placed).toBe(false);
    other.groups = [];
    restore(other, other.trash![1].id);
    expect(other.items).toMatchObject([{ id: note.id, x: 20, y: 60, placed: true }]);
  });
  it("acha espaço livre fora dos grupos", () => {
    const d = emptyDoc();
    d.groups.push(group("g"));
    const spot = freeSpot(d, CARD_W, 100, { x: 0, y: 0 });
    expect(isFree(d, { ...spot, w: CARD_W, h: 100 })).toBe(true);
  });
});

it("desenho: os pontos ficam relativos ao canto e nada sai da caixa", () => {
  const s = newStroke([{ points: [[100, 200, 0.5], [160, 260, 0.5]], color: "#000", size: 4, brush: "caneta" }]);
  for (const [x, y] of s.paths[0].points) { expect(x).toBeGreaterThan(0); expect(y).toBeGreaterThan(0); expect(x).toBeLessThan(s.bw); expect(y).toBeLessThan(s.bh); }
  expect(s.x + s.paths[0].points[0][0]).toBeCloseTo(100, 0);
});

describe("textos", () => {
  it("procura sem acento, em qualquer ordem", () => {
    expect(matches("estudio voz", "Gravar VOZ sem estúdio")).toBe(true);
    expect(matches("luz voz", "Gravar voz")).toBe(false);
    expect(wordsOf(newPage("https://a.com", { title: "Luz" }))).toContain("Luz");
  });
  it("título, relógio e dia", () => {
    expect(titleOf(newNote({ text: "\n## **Falta** decidir\n- a" }))).toBe("Falta decidir");
    expect([clock(5), clock(72), clock(3661)]).toEqual(["0:05", "1:12", "1:01:01"]);
    expect(dayLabel("2026-12-21", new Date(2026, 11, 22, 10))).toBe("Ontem, 21 de dezembro");
    expect(dayLabel("")).toBe("Sem data");
  });
  it("lê o CSV do Google Takeout uma vez por vídeo", () => {
    const csv = "Video ID,Playlist Video Creation Timestamp\ndQw4w9WgXcQ,2024-01-02T03:04:05+00:00\ndQw4w9WgXcQ,2024-01-02T03:04:05+00:00\nlixo\n";
    expect(readTakeout(csv)).toEqual([{ yt: "dQw4w9WgXcQ", addedAt: "2024-01-02T03:04:05.000Z" }]);
  });
});

it("imagem que uma versão antiga cortava volta inteira, sem passar do espaço que ocupava", () => {
  const old = (e: object) => ({ ...newPicture("media/a.png", 400, 200), placed: true, ...e });
  const d = checkDoc({ format: FORMAT, formatVersion: FORMAT_VERSION, groups: [], items: [old({ w: 216, h: 66 }), old({ w: 216, h: 300 }), old({ w: 216, h: 300, stretch: true })] });
  expect(d.items.map((o) => [o.w, o.h])).toEqual([[116, undefined], [216, undefined], [216, 300]]);
  expect(heightOf(d.items[0])).toBe(66);
});
