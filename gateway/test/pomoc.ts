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

/** Osoba z kodem dostępu (bez e-maila). */
export async function nowyKod(z: Zaleznosci, ksywka = "Tomek", dodatki: Record<string, unknown> = {}): Promise<{ id: number; kod: string }> {
  const r = await wywolaj(z, "POST", "/admin/osoby", { kod: ADMIN, body: { ksywka, ...dodatki } });
  if (r.status !== 201) throw new Error(`nie utworzono osoby: ${JSON.stringify(r.json)}`);
  return { id: r.json.id, kod: r.json.kod };
}

// ---------- Google: własny klucz RSA i tokeny podpisane jak przez Google ----------

const CLIENT_ID = "test-klient.apps.googleusercontent.com";
let para: CryptoKeyPair | null = null;

function b64url(b: ArrayBuffer | Uint8Array | string): string {
  const bajty = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  return btoa(String.fromCharCode(...bajty)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function kluczGoogle(): Promise<CryptoKeyPair> {
  para ??= (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  return para;
}

export async function jwksGoogle(): Promise<Response> {
  const jwk = (await crypto.subtle.exportKey("jwk", (await kluczGoogle()).publicKey)) as JsonWebKey;
  return Response.json({ keys: [{ ...jwk, kid: "test-kid", alg: "RS256", use: "sig" }] }, { headers: { "Cache-Control": "public, max-age=3600" } });
}

export async function tokenGoogle(email: string, nad: Record<string, unknown> = {}, teraz = "2026-12-01T12:00:00.000Z", kid = "test-kid"): Promise<string> {
  const s = Math.floor(new Date(teraz).getTime() / 1000);
  const naglowek = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const dane = b64url(JSON.stringify({ iss: "https://accounts.google.com", aud: CLIENT_ID, sub: "123", email, email_verified: true, name: "Jan Testowy", iat: s, exp: s + 3600, ...nad }));
  const podpis = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", (await kluczGoogle()).privateKey, new TextEncoder().encode(`${naglowek}.${dane}`));
  return `${naglowek}.${dane}.${b64url(podpis)}`;
}

export const GOOGLE_JWKS = { "https://www.googleapis.com/oauth2/v3/certs": () => jwksGoogle() };
