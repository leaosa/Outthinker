import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { pack, unpack } from "../src/file";
import { emptyDoc, newNote, newPicture } from "../src/model";

const measure = async () => ({ nw: 100, nh: 50, tint: "#ff0000", animated: false });
const json = (v: unknown) => strToU8(JSON.stringify(v));

describe("arquivo .board", () => {
  it("vai e volta com as imagens", async () => {
    const d = { ...emptyDoc(), name: "Curta" }, bytes = new Uint8Array([1, 2, 3]);
    d.items.push(newPicture("media/abc123.png", 10, 20, { why: "capa" }), newNote({ text: "olá, ção" }));
    const back = await unpack(pack(d, new Map([["media/abc123.png", bytes]])), measure);
    expect(back.doc).toEqual(d);
    expect(back.media.get("media/abc123.png")).toEqual(bytes);
  });
  it("recusa versão mais nova, lixo e zip de outra coisa", async () => {
    await expect(unpack(pack({ ...emptyDoc(), formatVersion: 9 }, new Map()), measure)).rejects.toThrow("versão mais nova");
    await expect(unpack(strToU8("oi"), measure)).rejects.toThrow("não é um quadro");
    await expect(unpack(zipSync({ "a.txt": strToU8("a") }), measure)).rejects.toThrow("não é um quadro");
    await expect(unpack(new Uint8Array([0x50, 0x4b, 1, 2]), measure)).rejects.toThrow("não é um quadro");
  });
  it("não aceita nomes de imagem que saiam da pasta", async () => {
    const zip = zipSync({ "board.json": json(emptyDoc()), "media/../../x.png": strToU8("x"), "media/ok1.png": strToU8("x") });
    expect([...(await unpack(zip, measure)).media.keys()]).toEqual(["media/ok1.png"]);
  });
});

it("abre um quadro do Outboard Outthink", async () => {
  const { doc, media } = await unpack(new Uint8Array(readFileSync("tests/fixtures/outboard-v1.board")), measure);
  expect(doc.format).toBe("outthinker");
  const kinds = doc.items.map((o) => o.type);
  expect(kinds).toContain("text");
  expect(kinds).toContain("stroke");
  expect(kinds).toContain("page");
  const image = doc.items.find((o) => o.type === "image");
  expect(image).toMatchObject({ nw: 100, nh: 50 });
  expect(media.has((image as { src: string }).src)).toBe(true);
  for (const o of doc.items) expect([o.x, o.y, o.w].every(Number.isFinite) && o.placed).toBe(true);
});

it("abre um quadro do Distraction Free Tube", async () => {
  const old = {
    format: "distraction-free-tube", formatVersion: 1, name: "Aulas", view: { x: 1, y: 2, scale: 0.5 },
    groups: [{ id: "g", name: "Som", color: "verde", x: 0, y: 0, w: 600, h: 400 }],
    videos: [{ id: "v", yt: "dQw4w9WgXcQ", title: "T", channel: "C", note: "porque sim", moments: [{ t: 3, label: "a" }], addedAt: "2026-01-02T00:00:00Z", placed: true, x: 10, y: 60, w: 280 }, { yt: "ruim" }],
    notes: [{ id: "n", text: "oi", color: "rosa", x: 5, y: 6, w: 200 }],
    strokes: [{ id: "s", x: 100, y: 100, points: [[0, 0, 0.5], [10, 10, 0.5]], color: "#000000", size: 6 }],
  };
  const { doc } = await unpack(json(old), measure);
  expect(doc).toMatchObject({ format: "outthinker", name: "Aulas", view: { x: 1, y: 2, scale: 0.5 } });
  expect(doc.items.map((o) => o.type)).toEqual(["video", "note", "stroke"]);
  expect(doc.items[0]).toMatchObject({ yt: "dQw4w9WgXcQ", why: "porque sim", placed: true, moments: [{ t: 3, label: "a" }] });
  await expect(unpack(json({ ...old, formatVersion: 2 }), measure)).rejects.toThrow("versão mais nova");
});
