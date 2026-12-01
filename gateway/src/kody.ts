import { BladHttp } from "./http";
import type { Env, Ktos } from "./typy";

/** Bez 0/O/1/I/L, żeby kod dało się przepisać z kartki. 31 znaków, 6 pozycji ≈ 887 mln kombinacji. */
const ALFABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const DLUGOSC_KONCOWKI = 6;
const LIMIT_BLEDOW_NA_GODZINE = 20;

export function normalizujNazwe(nazwa: string): string {
  const bezOgonkow = nazwa
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L");
  return bezOgonkow.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export function normalizujKod(kod: string): string {
  return kod.trim().toUpperCase();
}

export function losowaKoncowka(): string {
  const wynik: string[] = [];
  const bufor = new Uint8Array(1);
  while (wynik.length < DLUGOSC_KONCOWKI) {
    crypto.getRandomValues(bufor);
    const b = bufor[0]!;
    if (b < 248) wynik.push(ALFABET[b % 31]!); // 248 = 8 × 31, bez skrzywienia rozkładu
  }
  return wynik.join("");
}

export function nowyKodTekst(nazwa: string): string {
  const n = normalizujNazwe(nazwa) || "KOD";
  return `${n}-${losowaKoncowka()}`;
}

export async function skrot(tekst: string): Promise<string> {
  const bajty = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tekst));
  return [...new Uint8Array(bajty)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Porównanie sekretów w stałym czasie (przez skróty o równej długości). */
export async function rowneSekrety(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([skrot(a), skrot(b)]);
  let roznica = 0;
  for (let i = 0; i < x.length; i++) roznica |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return roznica === 0;
}

export function podgladKodu(nazwa: string, koncowka: string): string {
  return `${normalizujNazwe(nazwa) || "KOD"}-••••${koncowka}`;
}

function ip(req: Request): string {
  return req.headers.get("CF-Connecting-IP") ?? "nieznane";
}

function godzinaKlucz(teraz: Date): string {
  return teraz.toISOString().slice(0, 13);
}

async function sprawdzBlokade(env: Env, req: Request, teraz: Date): Promise<void> {
  const r = await env.DB.prepare("SELECT ile FROM bledne_proby WHERE ip = ? AND godzina = ?")
    .bind(ip(req), godzinaKlucz(teraz))
    .first<{ ile: number }>();
  if (r && r.ile >= LIMIT_BLEDOW_NA_GODZINE) {
    throw new BladHttp(429, "za_duzo_prob", "Za dużo błędnych kodów z tego adresu. Spróbuj za godzinę.");
  }
}

async function zapiszBlad(env: Env, req: Request, teraz: Date): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO bledne_proby (ip, godzina, ile) VALUES (?, ?, 1) ON CONFLICT (ip, godzina) DO UPDATE SET ile = ile + 1",
    ).bind(ip(req), godzinaKlucz(teraz)),
    env.DB.prepare("DELETE FROM bledne_proby WHERE godzina < ?").bind(godzinaKlucz(new Date(teraz.getTime() - 86_400_000))),
  ]);
}

function kodZNaglowka(req: Request): string | null {
  const h = req.headers.get("Authorization");
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? normalizujKod(m[1]!) : null;
}

async function kontoAdmina(env: Env, teraz: Date): Promise<Ktos> {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO kody (nazwa, kod_hash, rola, utworzono) VALUES ('Admin', 'admin:sekret-workera', 'admin', ?)",
  )
    .bind(teraz.toISOString())
    .run();
  const r = await env.DB.prepare("SELECT id, nazwa, rola FROM kody WHERE kod_hash = 'admin:sekret-workera'").first<Ktos>();
  return r!;
}

/**
 * Kto pyta. Bez nagłówka: null. Z błędnym kodem: 401 (i licznik prób z IP).
 */
export async function ktoPyta(env: Env, req: Request, teraz: Date): Promise<Ktos | null> {
  const kod = kodZNaglowka(req);
  if (!kod) return null;
  await sprawdzBlokade(env, req, teraz);
  if (env.ADMIN_KOD && (await rowneSekrety(kod, normalizujKod(env.ADMIN_KOD)))) return kontoAdmina(env, teraz);
  const r = await env.DB.prepare("SELECT id, nazwa, rola, aktywny FROM kody WHERE kod_hash = ? AND rola = 'kod'")
    .bind(await skrot(kod))
    .first<Ktos & { aktywny: number }>();
  if (!r) {
    await zapiszBlad(env, req, teraz);
    throw new BladHttp(401, "zly_kod", "Nie ma takiego kodu. Sprawdź, czy dobrze go przepisałeś.");
  }
  if (!r.aktywny) throw new BladHttp(403, "kod_wylaczony", "Ten kod jest wyłączony. Odezwij się do admina.");
  return { id: r.id, nazwa: r.nazwa, rola: r.rola };
}

export async function wymagajKodu(env: Env, req: Request, teraz: Date): Promise<Ktos> {
  const k = await ktoPyta(env, req, teraz);
  if (!k) throw new BladHttp(401, "brak_kodu", "Ta akcja wymaga kodu. Wpisz go w apce.");
  return k;
}

export async function wymagajAdmina(env: Env, req: Request, teraz: Date): Promise<Ktos> {
  if (!env.ADMIN_KOD) throw new BladHttp(503, "brak_admina", "Kod admina nie jest jeszcze ustawiony (sekret BRAMKA_KOD_ADMINA).");
  const k = await wymagajKodu(env, req, teraz);
  if (k.rola !== "admin") throw new BladHttp(403, "tylko_admin", "To widzi tylko admin.");
  return k;
}

export async function wymagajActions(env: Env, req: Request, teraz: Date): Promise<void> {
  if (!env.ACTIONS_SEKRET) throw new BladHttp(503, "brak_sekretu", "Sekret Actions nie jest ustawiony (BRAMKA_SEKRET_ACTIONS).");
  await sprawdzBlokade(env, req, teraz);
  const podany = req.headers.get("X-Actions-Sekret") ?? "";
  if (!podany || !(await rowneSekrety(podany, env.ACTIONS_SEKRET))) {
    await zapiszBlad(env, req, teraz);
    throw new BladHttp(401, "zly_sekret", "Zły sekret Actions.");
  }
}

// ---------- Zarządzanie kodami (admin) ----------

export interface WierszKodu {
  id: number;
  nazwa: string;
  podglad: string;
  rola: string;
  aktywny: boolean;
  utworzono: string;
  zmieniono: string | null;
  kupony: number;
  ostatni_kupon: string | null;
}

export async function listaKodow(env: Env): Promise<WierszKodu[]> {
  const { results } = await env.DB.prepare(
    `SELECT k.id, k.nazwa, k.koncowka, k.rola, k.aktywny, k.utworzono, k.zmieniono,
            COUNT(c.id) AS kupony, MAX(c.utworzono) AS ostatni_kupon
     FROM kody k LEFT JOIN kupony c ON c.kod_id = k.id
     GROUP BY k.id ORDER BY k.rola = 'kod', k.nazwa COLLATE NOCASE`,
  ).all<{ id: number; nazwa: string; koncowka: string; rola: string; aktywny: number; utworzono: string; zmieniono: string | null; kupony: number; ostatni_kupon: string | null }>();
  return results.map((r) => ({
    id: r.id,
    nazwa: r.nazwa,
    podglad: r.rola === "kod" ? podgladKodu(r.nazwa, r.koncowka) : r.rola === "admin" ? "sekret Workera" : "bez logowania",
    rola: r.rola,
    aktywny: !!r.aktywny,
    utworzono: r.utworzono,
    zmieniono: r.zmieniono,
    kupony: r.kupony,
    ostatni_kupon: r.ostatni_kupon,
  }));
}

function sprawdzNazwe(nazwa: unknown): string {
  if (typeof nazwa !== "string" || !nazwa.trim() || nazwa.trim().length > 40) {
    throw new BladHttp(400, "zla_nazwa", "Nazwa: od 1 do 40 znaków, np. imię znajomego.");
  }
  if (!normalizujNazwe(nazwa)) throw new BladHttp(400, "zla_nazwa", "Nazwa musi zawierać literę albo cyfrę.");
  return nazwa.trim();
}

export async function utworzKod(env: Env, nazwa: unknown, teraz: Date): Promise<{ id: number; nazwa: string; kod: string }> {
  const n = sprawdzNazwe(nazwa);
  const istnieje = await env.DB.prepare("SELECT 1 FROM kody WHERE nazwa = ? COLLATE NOCASE AND rola = 'kod'").bind(n).first();
  if (istnieje) throw new BladHttp(409, "nazwa_zajeta", "Kod o tej nazwie już istnieje. Użyj „nowy kod”, jeśli ktoś zgubił stary.");
  const kod = nowyKodTekst(n);
  const r = await env.DB.prepare("INSERT INTO kody (nazwa, kod_hash, koncowka, rola, utworzono) VALUES (?, ?, ?, 'kod', ?) RETURNING id")
    .bind(n, await skrot(kod), kod.slice(-2), teraz.toISOString())
    .first<{ id: number }>();
  return { id: r!.id, nazwa: n, kod };
}

async function kodPoId(env: Env, id: number): Promise<{ id: number; nazwa: string; rola: string }> {
  const r = await env.DB.prepare("SELECT id, nazwa, rola FROM kody WHERE id = ?").bind(id).first<{ id: number; nazwa: string; rola: string }>();
  if (!r) throw new BladHttp(404, "nie_ma_kodu", "Nie ma takiego kodu.");
  if (r.rola !== "kod") throw new BladHttp(400, "kod_systemowy", "Kodu admina i apki nie zmienia się tutaj.");
  return r;
}

export async function przelaczKod(env: Env, id: number, aktywny: boolean, teraz: Date): Promise<void> {
  await kodPoId(env, id);
  await env.DB.prepare("UPDATE kody SET aktywny = ?, zmieniono = ? WHERE id = ?").bind(aktywny ? 1 : 0, teraz.toISOString(), id).run();
}

/** Nowy kod dla tej samej osoby: stary przestaje działać, historia zostaje. */
export async function wymienKod(env: Env, id: number, teraz: Date): Promise<{ id: number; nazwa: string; kod: string }> {
  const r = await kodPoId(env, id);
  const kod = nowyKodTekst(r.nazwa);
  await env.DB.prepare("UPDATE kody SET kod_hash = ?, koncowka = ?, aktywny = 1, zmieniono = ? WHERE id = ?")
    .bind(await skrot(kod), kod.slice(-2), teraz.toISOString(), id)
    .run();
  return { id, nazwa: r.nazwa, kod };
}
