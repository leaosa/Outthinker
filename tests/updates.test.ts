import { afterEach, beforeEach, expect, test, vi } from "vitest";

let current = "1.1.3";
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => current }));
vi.mock("../src/boards", () => ({ inApp: true }));

/** Abre o app com a release `tag`, feita do commit `sha`; devolve os avisos. */
async function open(tag: string, sha: string, manual = false): Promise<string[]> {
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(url.endsWith("/releases/latest") ? { tag_name: tag, html_url: "x" } : { sha }));
  const { checkForUpdate } = await import("../src/updates");
  const said: string[] = [];
  await checkForUpdate((t) => said.push(t), manual);
  return said;
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_UPDATE_REPO", "dono/app");
  vi.stubEnv("VITE_BUILD_SHA", "aaa");
  current = "1.1.3";
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test("a mesma versão não gera aviso", async () => {
  expect(await open("v1.1.3", "aaa")).toEqual([]);
  expect(await open("v1.1.3", "bbb")).toEqual([]);
});

test("versão mais antiga não gera aviso", async () => {
  expect(await open("v1.1.2", "bbb")).toEqual([]);
});

test("release do mesmo commit não gera aviso, mesmo com outro número", async () => {
  current = "0.1.0";
  expect(await open("v1.1.2", "aaa")).toEqual([]);
  expect(await open("v1.1.2", "aaa", true)).toEqual(["Você está na versão mais recente (0.1.0)."]);
});

test("versão mais nova avisa", async () => {
  expect(await open("v1.1.4", "bbb")).toEqual(["Nova versão 1.1.4 disponível."]);
});
