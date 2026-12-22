import { expect, it } from "vitest";
import { readText } from "../src/capture";
import { toggleTask } from "../src/md";

it("separa vídeos, páginas, imagens e texto", () => {
  expect(readText("https://youtu.be/dQw4w9WgXcQ?t=30")).toMatchObject({ text: "", urls: [], videos: [{ id: "dQw4w9WgXcQ", start: 30 }] });
  expect(readText("https://exemplo.com/a.")).toMatchObject({ text: "", urls: ["https://exemplo.com/a"], videos: [] });
  expect(readText("https://exemplo.com/a.gif")).toMatchObject({ text: "", urls: [], images: ["https://exemplo.com/a.gif"] });
  expect(readText("ver isto: https://exemplo.com/a depois")).toMatchObject({ text: "ver isto: https://exemplo.com/a depois", urls: ["https://exemplo.com/a"] });
  expect(readText("só um texto")).toMatchObject({ text: "só um texto", urls: [], videos: [], images: [] });
});

it("marca e desmarca a tarefa certa, sem mexer em blocos de código", () => {
  const md = "- [ ] a\n```\n- [ ] código\n```\n- [x] b";
  expect(toggleTask(md, 0)).toBe(md.replace("[ ] a", "[x] a"));
  expect(toggleTask(md, 1)).toBe(md.replace("[x] b", "[ ] b"));
});
