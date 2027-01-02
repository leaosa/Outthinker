/**
 * Verificação de nova versão ao abrir o app.
 *
 * - Só consulta a última release publicada no GitHub, uma vez por abertura.
 * - Não baixa nada e não abre nada sozinho: só mostra um aviso.
 * - O repositório vem do build (VITE_UPDATE_REPO, definido no GitHub Actions),
 *   então nenhum nome de usuário fica escrito no código. Sem ele, não faz nada.
 * - A release feita do mesmo commit deste build (VITE_BUILD_SHA) é a mesma versão,
 *   mesmo que o número dela tenha ficado diferente do número do app.
 */
import { getVersion } from "@tauri-apps/api/app";
import { inApp } from "./boards";

const REPO = import.meta.env.VITE_UPDATE_REPO as string | undefined;
const SHA = import.meta.env.VITE_BUILD_SHA as string | undefined;

type Tell = (text: string, url?: string) => void;

/**
 * Procura uma versão nova. Ao abrir o app (`manual = false`) só avisa se houver
 * novidade; pelo menu (`manual = true`) também diz quando está tudo em dia ou
 * quando não deu para verificar.
 */
export async function checkForUpdate(tell: Tell, manual = false): Promise<void> {
  const say = (msg: string) => { if (manual) tell(msg); };
  if (!REPO || !inApp) return say("A verificação de versão só funciona nos builds feitos pelo GitHub.");
  try {
    const current = await getVersion();
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) {
      return say("Nenhuma versão publicada encontrada. O repositório precisa ser público e ter uma release publicada.");
    }
    if (!res.ok) return say(`Não foi possível verificar agora (GitHub respondeu ${res.status}).`);
    const release = (await res.json()) as { tag_name?: string; html_url?: string };
    const latest = (release.tag_name ?? "").replace(/^v/i, "");
    if (latest && isNewer(latest, current) && !(await sameBuild(release.tag_name!))) tell(`Nova versão ${latest} disponível.`, release.html_url);
    else say(`Você está na versão mais recente (${current}).`);
  } catch {
    say("Não foi possível verificar: sem internet ou o GitHub não respondeu.");
  }
}

/** A release saiu do mesmo commit que este build? Na dúvida, não. */
async function sameBuild(tag: string): Promise<boolean> {
  if (!SHA) return false;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(tag)}`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok && ((await res.json()) as { sha?: string }).sha === SHA;
  } catch {
    return false;
  }
}

/** Compara versões no formato 1.2.3. */
export function isNewer(latest: string, current: string): boolean {
  const a = latest.split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const b = current.split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}
