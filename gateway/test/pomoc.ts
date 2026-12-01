import { env } from "cloudflare:test";
import { obsluz, type Zaleznosci } from "../src/app";

export const ADMIN = "ADMIN-TESTOWY-KOD";
export const ACTIONS = "sekret-actions-testowy";

/** Zegar i fetch do podmiany w testach. */
export function zaleznosci(teraz = "2026-12-01T12:00:00.000Z", fetchy: Partial<Record<string, (r: Request) => Response | Promise<Response>>> = {}): Zaleznosci & { ustawCzas(t: string): void; wywolania: Request[] } {
  let czas = new Date(teraz);
  const wywolania: Request[] = [];
  return {
    teraz: () => new Date(czas),
    ustawCzas(t: string) {
      czas = new Date(t);
    },
    wywolania,
    pamiec: new Map(),
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input as RequestInfo, init);
      wywolania.push(req);
      for (const [prefiks, f] of Object.entries(fetchy)) {
        if (req.url.startsWith(prefiks) && f) return f(req);
      }
      return new Response("nie ma", { status: 404 });
    },
  };
}

export async function wywolaj(
  z: Zaleznosci,
  metoda: string,
  sciezka: string,
  opcje: { kod?: string; body?: unknown; naglowki?: Record<string, string>; ip?: string } = {},
): Promise<{ status: number; json: any; res: Response }> {
  const naglowki: Record<string, string> = { "CF-Connecting-IP": opcje.ip ?? "1.2.3.4", ...opcje.naglowki };
  if (opcje.kod) naglowki.Authorization = `Bearer ${opcje.kod}`;
  if (opcje.body !== undefined) naglowki["Content-Type"] = "application/json";
  const res = await obsluz(
    new Request(`https://bramka.test${sciezka}`, {
      method: metoda,
      headers: naglowki,
      body: opcje.body !== undefined ? JSON.stringify(opcje.body) : undefined,
    }),
    env,
    z,
  );
  const tekst = await res.clone().text();
  let json: any = null;
  try {
    json = tekst ? JSON.parse(tekst) : null;
  } catch {
    json = tekst;
  }
  return { status: res.status, json, res };
}

export async function nowyKod(z: Zaleznosci, nazwa = "Tomek"): Promise<{ id: number; kod: string }> {
  const r = await wywolaj(z, "POST", "/admin/kody", { kod: ADMIN, body: { nazwa } });
  if (r.status !== 201) throw new Error(`nie utworzono kodu: ${JSON.stringify(r.json)}`);
  return { id: r.json.id, kod: r.json.kod };
}
