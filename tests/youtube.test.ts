import { describe, expect, it } from "vitest";
import { embedUrl, findVideo } from "../src/youtube";

const ID = "dQw4w9WgXcQ";

describe("findVideo", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?app=desktop&v=${ID}&list=WL&index=3`,
    `https://youtu.be/${ID}?si=abc123`,
    `youtu.be/${ID}`,
    `https://youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/live/${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `Veja este vídeo: https://youtu.be/${ID}.`,
    `Título do vídeo\nhttps://youtu.be/${ID}`,
  ])("acha o vídeo em %s", (text) => expect(findVideo(text)?.id).toBe(ID));

  it.each([
    "",
    "bom dia",
    "https://vimeo.com/123456",
    "https://www.youtube.com/@canal",
    "https://www.youtube.com/playlist?list=PL123",
    `https://youtube.com.exemplo.com/watch?v=${ID}`,
    `https://youtu.be/${ID}extra`,
  ])("recusa %s", (text) => expect(findVideo(text)).toBeNull());

  it.each([["90", 90], ["90s", 90], ["1m30s", 90], ["1h2m3s", 3723], ["abc", 0]])("lê t=%s", (t, s) =>
    expect(findVideo(`https://youtu.be/${ID}?t=${t}`)?.start).toBe(s),
  );
});

it("monta o endereço do player com a origem do app", () => {
  const u = new URL(embedUrl({ id: ID, start: 90 }, "http://tauri.localhost"));
  expect(u.pathname).toBe(`/embed/${ID}`);
  expect(u.searchParams.get("origin")).toBe("http://tauri.localhost");
  expect(u.searchParams.get("start")).toBe("90");
});
