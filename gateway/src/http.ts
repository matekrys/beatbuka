export class BladHttp extends Error {
  constructor(
    public status: number,
    public kod: string,
    komunikat: string,
    public dodatki: Record<string, unknown> = {},
  ) {
    super(komunikat);
  }
}

export function json(dane: unknown, status = 200, naglowki: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(dane), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...naglowki },
  });
}

export function blad(status: number, kod: string, komunikat: string, dodatki: Record<string, unknown> = {}): Response {
  return json({ blad: kod, komunikat, ...dodatki }, status);
}

export async function cialo<T = Record<string, unknown>>(req: Request): Promise<T> {
  const tekst = await req.text();
  if (tekst.length > 200_000) throw new BladHttp(413, "za_duze", "Za duże zapytanie.");
  if (!tekst) return {} as T;
  try {
    const d = JSON.parse(tekst);
    if (d === null || typeof d !== "object" || Array.isArray(d)) throw new Error();
    return d as T;
  } catch {
    throw new BladHttp(400, "zly_json", "Treść zapytania musi być obiektem JSON.");
  }
}

const LOKALNY = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export function originDozwolony(origin: string | null, dozwolone: string): boolean {
  if (!origin) return false;
  if (LOKALNY.test(origin)) return true;
  return dozwolone
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(origin);
}

export function dodajNaglowki(res: Response, origin: string | null, dozwolone: string): Response {
  const r = new Response(res.body, res);
  r.headers.set("Cache-Control", "no-store");
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.append("Vary", "Origin");
  if (originDozwolony(origin, dozwolone)) {
    r.headers.set("Access-Control-Allow-Origin", origin!);
    r.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    r.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    r.headers.set("Access-Control-Max-Age", "86400");
  }
  return r;
}
