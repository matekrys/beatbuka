import { BladHttp } from "./http";

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const WYSTAWCY = ["accounts.google.com", "https://accounts.google.com"];
const ODCHYLKA_S = 120;

interface Jwk extends JsonWebKey {
  kid: string;
}

export interface TozsamoscGoogle {
  email: string;
  imie: string | null;
  /** given_name z Google (samo imię): z niego powstaje ksywka nowego konta. */
  imie_wlasne: string | null;
}

function b64url(s: string): Uint8Array {
  const b = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function zly(): never {
  throw new BladHttp(401, "zly_token_google", "Logowanie Google nie powiodło się. Spróbuj ponownie.");
}

async function klucze(f: Fetch, pamiec: Map<string, unknown>, teraz: Date, odswiez: boolean): Promise<Jwk[]> {
  const wpis = pamiec.get("google-jwks") as { do: number; klucze: Jwk[] } | undefined;
  if (!odswiez && wpis && wpis.do > teraz.getTime()) return wpis.klucze;
  const r = await f(JWKS_URL, { headers: { "User-Agent": "beatbuka-bramka" } });
  if (!r.ok) throw new BladHttp(503, "google_niedostepny", "Usługa logowania Google jest chwilowo niedostępna. Spróbuj ponownie za chwilę.");
  const j = (await r.json()) as { keys?: Jwk[] };
  const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get("Cache-Control") ?? "")?.[1] ?? 3600);
  const lista = Array.isArray(j.keys) ? j.keys : [];
  pamiec.set("google-jwks", { do: teraz.getTime() + Math.min(maxAge, 86_400) * 1000, klucze: lista });
  return lista;
}

/** Sprawdza token ID z Google Identity Services i zwraca potwierdzony adres e-mail. */
export async function sprawdzTokenGoogle(
  token: unknown,
  clientId: string | undefined,
  f: Fetch,
  pamiec: Map<string, unknown>,
  teraz: Date,
): Promise<TozsamoscGoogle> {
  if (!clientId) throw new BladHttp(503, "brak_google", "Logowanie Google nie jest jeszcze skonfigurowane. Użyj kodu dostępu.");
  if (typeof token !== "string" || token.length > 4096) zly();
  const czesci = token.split(".");
  if (czesci.length !== 3) zly();
  let naglowek: { alg?: string; kid?: string };
  let dane: Record<string, unknown>;
  try {
    naglowek = JSON.parse(new TextDecoder().decode(b64url(czesci[0]!)));
    dane = JSON.parse(new TextDecoder().decode(b64url(czesci[1]!)));
  } catch {
    zly();
  }
  if (naglowek.alg !== "RS256" || !naglowek.kid) zly();
  let jwk = (await klucze(f, pamiec, teraz, false)).find((k) => k.kid === naglowek.kid);
  if (!jwk) jwk = (await klucze(f, pamiec, teraz, true)).find((k) => k.kid === naglowek.kid);
  if (!jwk) zly();
  const klucz = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", klucz, b64url(czesci[2]!), new TextEncoder().encode(`${czesci[0]}.${czesci[1]}`));
  if (!ok) zly();
  const s = Math.floor(teraz.getTime() / 1000);
  if (!WYSTAWCY.includes(String(dane.iss))) zly();
  const aud = Array.isArray(dane.aud) ? dane.aud : [dane.aud];
  if (!aud.includes(clientId)) zly();
  if (typeof dane.exp !== "number" || dane.exp + ODCHYLKA_S < s) zly();
  if (typeof dane.iat === "number" && dane.iat - ODCHYLKA_S > s) zly();
  if (typeof dane.nbf === "number" && dane.nbf - ODCHYLKA_S > s) zly();
  if (typeof dane.email !== "string" || !dane.email.includes("@")) zly();
  if (dane.email_verified !== true && dane.email_verified !== "true") {
    throw new BladHttp(403, "email_niepotwierdzony", "Adres e-mail konta Google nie jest potwierdzony.");
  }
  return {
    email: dane.email.trim().toLowerCase(),
    imie: typeof dane.name === "string" ? dane.name.slice(0, 80) : null,
    imie_wlasne: typeof dane.given_name === "string" && dane.given_name.trim() ? dane.given_name.trim().slice(0, 40) : null,
  };
}
