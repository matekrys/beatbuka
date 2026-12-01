import type { Env } from "./typy";

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface WynikUruchomienia {
  ok: boolean;
  status: number;
  komunikat: string;
}

/**
 * Czy workflow ma przebieg w kolejce albo w toku (concurrency „dane” i tak nie puści dwóch naraz).
 * null = nie wiadomo (brak tokenu albo błąd GitHuba); wtedy decyduje blokada w D1.
 */
export async function trwaPrzebieg(f: Fetch, env: Env, plik: string): Promise<boolean | null> {
  if (!env.GH_TOKEN) return null;
  try {
    const r = await f(`https://api.github.com/repos/${env.GH_REPO}/actions/workflows/${encodeURIComponent(plik)}/runs?per_page=5`, {
      headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "beatbuka-bramka" },
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { workflow_runs?: { status?: string }[] };
    return (j.workflow_runs ?? []).some((w) => w.status !== "completed");
  } catch {
    return null;
  }
}

/** Uruchamia workflow_dispatch. Token tylko w nagłówku, nigdy w komunikatach. */
export async function uruchomWorkflow(f: Fetch, env: Env, plik: string, inputs: Record<string, string>): Promise<WynikUruchomienia> {
  if (!env.GH_TOKEN) return { ok: false, status: 0, komunikat: "Brak tokenu GitHuba w bramce (sekret BRAMKA_GH_TOKEN)." };
  const url = `https://api.github.com/repos/${env.GH_REPO}/actions/workflows/${encodeURIComponent(plik)}/dispatches`;
  try {
    const r = await f(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "beatbuka-bramka",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: env.GH_REF, inputs }),
    });
    if (r.status === 204 || r.status === 200) return { ok: true, status: r.status, komunikat: "uruchomiono" };
    const powod =
      r.status === 401
        ? "token GitHuba jest nieważny albo wygasł"
        : r.status === 403
          ? "token GitHuba nie ma uprawnienia Actions: Read and write albo GitHub ogranicza zapytania"
          : r.status === 404
            ? `GitHub nie widzi workflow ${plik} (zła nazwa pliku albo token bez dostępu do repo)`
            : r.status === 422
              ? `workflow ${plik} nie przyjmuje uruchomienia z przycisku (brak workflow_dispatch albo złe parametry)`
              : `GitHub odpowiedział ${r.status}`;
    return { ok: false, status: r.status, komunikat: powod };
  } catch {
    return { ok: false, status: 0, komunikat: "brak połączenia z GitHubem" };
  }
}
