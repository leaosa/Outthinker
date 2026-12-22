import { expect, it } from "vitest";
import { readAbout } from "../src/preview";

it("lê descrição, palavras-chave e gênero da página do vídeo, inteiros", () => {
  const html = `<html><head><title>x</title></head><body><script>var x = {"videoDetails":{"title":"x","keywords":["aquarela","tinta"],"shortDescription":"Como pintar \\"céus\\"\\nSiga: https://exemplo.com\\nPapel e pincel"},"microformat":{"category":"Film \\u0026 Animation"}};</script></body></html>`;
  expect(readAbout(html)).toEqual({ about: 'Como pintar "céus"\nSiga: https://exemplo.com\nPapel e pincel\naquarela, tinta', genre: "Film & Animation" });
});
it("página de verificação não vira descrição", () => {
  expect(readAbout("<html><title>YouTube</title><body>Confirme que você não é um robô</body></html>")).toBeNull();
});
