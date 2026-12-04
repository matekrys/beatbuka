import { wpisy, wpisz } from "./dziennik";
import { sprawdzTokenGoogle } from "./google";
import { BladHttp } from "./http";
import type { Env, Ktos } from "./typy";

/** Bez 0/O/1/I/L, żeby kod dało się przepisać z kartki. 31 znaków, 6 pozycji ≈ 887 mln kombinacji. */
const ALFABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const DLUGOSC_KONCOWKI = 6;
const LIMIT_BLEDOW_NA_GODZINE = 20;
const PREFIKS_SESJI = "bb_s_";
const SESJA_DNI = 30;
/** Ochrona przed masowym zakładaniem kont: najwyżej tyle nowych kont na godzinę (wszystkie razem). */
const MAKS_NOWYCH_KONT_NA_GODZINE = 30;

// ---------- Kody ----------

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
  return `${normalizujNazwe(nazwa) || "KOD"}-${losowaKoncowka()}`;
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

export function podgladKodu(ksywka: string, koncowka: string): string {
  return `${normalizujNazwe(ksywka) || "KOD"}-••••${koncowka}`;
}

// ---------- Ochrona przed zgadywaniem ----------

function ip(req: Request): string {
  return req.headers.get("CF-Connecting-IP") ?? "nieznane";
}

function godzinaKlucz(teraz: Date): string {
  return teraz.toISOString().slice(0, 13);
}

async function sprawdzBlokade(env: Env, req: Request, teraz: Date): Promise<void> {
  const r = await env.DB.prepare("SELECT ile FROM bledne_proby WHERE ip = ? AND godzina = ?").bind(ip(req), godzinaKlucz(teraz)).first<{ ile: number }>();
  if (r && r.ile >= LIMIT_BLEDOW_NA_GODZINE) {
    throw new BladHttp(429, "za_duzo_prob", "Zbyt wiele nieudanych prób logowania. Spróbuj ponownie za godzinę.");
  }
}

async function zapiszBlad(env: Env, req: Request, teraz: Date): Promise<void> {
  await env.DB.prepare("INSERT INTO bledne_proby (ip, godzina, ile) VALUES (?, ?, 1) ON CONFLICT (ip, godzina) DO UPDATE SET ile = ile + 1")
    .bind(ip(req), godzinaKlucz(teraz))
    .run();
}

// ---------- Kto pyta ----------

interface WierszOsoby {
  id: number;
  ksywka: string;
  rola: Ktos["rola"];
  aktywny: number;
  limit_odswiezen: number | null;
  limit_kuponow: number | null;
}

const KOLUMNY = "o.id, o.ksywka, o.rola, o.aktywny, o.limit_odswiezen, o.limit_kuponow";

function ktosZ(w: WierszOsoby): Ktos {
  return { id: w.id, nazwa: w.ksywka, rola: w.rola, limit_odswiezen: w.limit_odswiezen, limit_kuponow: w.limit_kuponow };
}

function zablokowany(): never {
  throw new BladHttp(403, "konto_zablokowane", "Dostęp do konta jest zablokowany. Skontaktuj się z administratorem.");
}

async function kontoAdmina(env: Env, teraz: Date): Promise<Ktos> {
  await env.DB.prepare("INSERT OR IGNORE INTO osoby (ksywka, rola, znacznik, utworzono) VALUES ('Admin', 'admin', 'admin-sekret', ?)").bind(teraz.toISOString()).run();
  const w = await env.DB.prepare(`SELECT ${KOLUMNY} FROM osoby o WHERE o.znacznik = 'admin-sekret'`).first<WierszOsoby>();
  return ktosZ(w!);
}

function bearer(req: Request): string | null {
  const h = req.headers.get("Authorization");
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1]!.trim() : null;
}

/** Kto pyta: sesja Google, kod dostępu albo kod admina z sekretu. Bez nagłówka: null. Zły: 401. */
export async function ktoPyta(env: Env, req: Request, teraz: Date): Promise<Ktos | null> {
  const b = bearer(req);
  if (!b) return null;
  await sprawdzBlokade(env, req, teraz);

  if (b.startsWith(PREFIKS_SESJI)) {
    const w = await env.DB.prepare(
      `SELECT ${KOLUMNY}, s.wygasa FROM sesje s JOIN osoby o ON o.id = s.osoba_id WHERE s.token_hash = ?`,
    )
      .bind(await skrot(b))
      .first<WierszOsoby & { wygasa: string }>();
    if (!w || w.wygasa < teraz.toISOString()) {
      await zapiszBlad(env, req, teraz);
      throw new BladHttp(401, "sesja_wygasla", "Sesja wygasła. Zaloguj się ponownie.");
    }
    if (!w.aktywny) zablokowany();
    return ktosZ(w);
  }

  const kod = normalizujKod(b);
  if (env.ADMIN_KOD && (await rowneSekrety(kod, normalizujKod(env.ADMIN_KOD)))) return kontoAdmina(env, teraz);
  const w = await env.DB.prepare(`SELECT ${KOLUMNY} FROM osoby o WHERE o.kod_hash = ? AND o.rola IN ('gracz', 'admin')`)
    .bind(await skrot(kod))
    .first<WierszOsoby>();
  if (!w) {
    await zapiszBlad(env, req, teraz);
    throw new BladHttp(401, "zly_kod", "Nieprawidłowy kod dostępu.");
  }
  if (!w.aktywny) zablokowany();
  return ktosZ(w);
}

export async function wymagajKodu(env: Env, req: Request, teraz: Date): Promise<Ktos> {
  const k = await ktoPyta(env, req, teraz);
  if (!k) throw new BladHttp(401, "brak_logowania", "Ta operacja wymaga zalogowania.");
  return k;
}

export async function wymagajAdmina(env: Env, req: Request, teraz: Date): Promise<Ktos> {
  const k = await wymagajKodu(env, req, teraz);
  if (k.rola !== "admin") throw new BladHttp(403, "tylko_admin", "Brak uprawnień administratora.");
  return k;
}

export async function wymagajActions(env: Env, req: Request, teraz: Date): Promise<void> {
  if (!env.ACTIONS_SEKRET) throw new BladHttp(503, "brak_sekretu", "Sekret Actions nie jest ustawiony (BRAMKA_SEKRET_ACTIONS).");
  await sprawdzBlokade(env, req, teraz);
  const podany = req.headers.get("X-Actions-Sekret") ?? "";
  if (!podany || !(await rowneSekrety(podany, env.ACTIONS_SEKRET))) {
    await zapiszBlad(env, req, teraz);
    throw new BladHttp(401, "zly_sekret", "Nieprawidłowy sekret Actions.");
  }
}

// ---------- Logowanie Google i sesje ----------

function tokenSesji(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return PREFIKS_SESJI + btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function logowanieGoogle(env: Env, req: Request, credential: unknown, f: Fetch, pamiec: Map<string, unknown>, teraz: Date) {
  await sprawdzBlokade(env, req, teraz);
  let ja;
  try {
    ja = await sprawdzTokenGoogle(credential, env.GOOGLE_CLIENT_ID, f, pamiec, teraz);
  } catch (e) {
    if (e instanceof BladHttp && e.status === 401) await zapiszBlad(env, req, teraz);
    throw e;
  }
  // Pierwszy admin: Gmail autora z sekretu BRAMKA_ADMIN_EMAIL loguje do konta admina.
  let w: WierszOsoby | null = null;
  if (env.ADMIN_EMAIL && (await rowneSekrety(ja.email, env.ADMIN_EMAIL.trim().toLowerCase()))) {
    const admin = await kontoAdmina(env, teraz);
    w = { id: admin.id, ksywka: admin.nazwa, rola: "admin", aktywny: 1, limit_odswiezen: null, limit_kuponow: null };
  } else {
    w = await env.DB.prepare(`SELECT ${KOLUMNY} FROM osoby o WHERE o.email = ? AND o.rola IN ('gracz', 'admin')`).bind(ja.email).first<WierszOsoby>();
  }
  // Konta otwarte (decyzja autora z 2026-12-04): nieznany adres od razu dostaje konto gracza. Prośby o dostęp nie blokują.
  if (!w) w = await noweKontoGoogle(env, ja.email, ja.imie_wlasne ?? ja.imie, teraz);
  if (!w.aktywny) zablokowany();
  const token = tokenSesji();
  const wygasa = new Date(teraz.getTime() + SESJA_DNI * 86_400_000).toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sesje (token_hash, osoba_id, utworzono, wygasa, sposob) VALUES (?, ?, ?, ?, 'google')").bind(await skrot(token), w.id, teraz.toISOString(), wygasa),
    ...wpisy(env.DB, w.id, "logowanie", "Google", teraz),
  ]);
  return { token, wygasa, osoba: ktosZ(w) };
}

/** Ksywka z imienia w Google: pierwsze słowo, a gdy zajęta, z kolejnym numerem („Jan 2”). */
async function wolnaKsywka(env: Env, imie: string | null): Promise<string> {
  const pierwsze = (imie ?? "").trim().split(/\s+/)[0] ?? "";
  const baza = pierwsze && normalizujNazwe(pierwsze) ? pierwsze.slice(0, 30) : "Gracz";
  for (let n = 1; n < 1000; n++) {
    const k = n === 1 ? baza : `${baza} ${n}`;
    if (!(await env.DB.prepare("SELECT 1 FROM osoby WHERE ksywka = ? COLLATE NOCASE").bind(k).first())) return k;
  }
  return `${baza} ${losowaKoncowka()}`;
}

async function noweKontoGoogle(env: Env, email: string, imie: string | null, teraz: Date): Promise<WierszOsoby> {
  const godzinaTemu = new Date(teraz.getTime() - 3_600_000).toISOString();
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM osoby WHERE utworzono > ? AND znacznik IS NULL").bind(godzinaTemu).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAKS_NOWYCH_KONT_NA_GODZINE) {
    throw new BladHttp(503, "rejestracja_wstrzymana", "Zakładanie nowych kont jest chwilowo wstrzymane. Spróbuj ponownie za godzinę.");
  }
  const ksywka = await wolnaKsywka(env, imie);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO osoby (ksywka, email, rola, utworzono) VALUES (?, ?, 'gracz', ?)").bind(ksywka, email, teraz.toISOString()),
      env.DB.prepare("DELETE FROM prosby WHERE email = ?").bind(email),
    ]);
  } catch (e) {
    if (!String(e).includes("UNIQUE")) throw e; // dwa logowania naraz: konto już powstało
  }
  const w = await env.DB.prepare(`SELECT ${KOLUMNY} FROM osoby o WHERE o.email = ?`).bind(email).first<WierszOsoby>();
  if (!w) throw new BladHttp(500, "konto", "Nie udało się utworzyć konta. Spróbuj ponownie.");
  await wpisz(env.DB, w.id, "konto", "nowe konto Google", teraz);
  return w;
}

/** Zmiana własnej ksywki przez użytkownika (PUT /auth/ja). */
export async function zmienWlasnaKsywke(env: Env, ktos: Ktos, d: Record<string, unknown>, teraz: Date): Promise<string> {
  const o = await env.DB.prepare("SELECT ksywka, znacznik FROM osoby WHERE id = ?").bind(ktos.id).first<{ ksywka: string; znacznik: string | null }>();
  if (!o) throw new BladHttp(404, "nie_ma_osoby", "Nie znaleziono konta.");
  if (o.znacznik === "apka") throw new BladHttp(400, "konto_systemowe", "Konta Apka nie można zmieniać.");
  const ksywka = sprawdzKsywke(d.ksywka);
  if (ksywka === o.ksywka) return ksywka;
  const zajeta = await env.DB.prepare("SELECT 1 FROM osoby WHERE ksywka = ? COLLATE NOCASE AND id != ?").bind(ksywka, ktos.id).first();
  if (zajeta || ksywka.toLowerCase() === "apka" || ksywka.toLowerCase() === "automat") throw new BladHttp(409, "ksywka_zajeta", "Ta ksywka jest już zajęta.");
  await env.DB.batch([
    env.DB.prepare("UPDATE osoby SET ksywka = ?, zmieniono = ? WHERE id = ?").bind(ksywka, teraz.toISOString(), ktos.id),
    ...wpisy(env.DB, ktos.id, "konto", `zmiana ksywki: ${o.ksywka} → ${ksywka}`, teraz),
  ]);
  return ksywka;
}

export async function wyloguj(env: Env, req: Request, ktos: Ktos, teraz: Date): Promise<boolean> {
  const b = bearer(req);
  if (!b?.startsWith(PREFIKS_SESJI)) return false;
  await env.DB.batch([env.DB.prepare("DELETE FROM sesje WHERE token_hash = ?").bind(await skrot(b)), ...wpisy(env.DB, ktos.id, "wylogowanie", null, teraz)]);
  return true;
}

// ---------- Zarządzanie osobami (admin) ----------

function sprawdzKsywke(v: unknown): string {
  if (typeof v !== "string" || !v.trim() || v.trim().length > 40) throw new BladHttp(400, "zla_ksywka", "Ksywka: od 1 do 40 znaków.");
  if (!normalizujNazwe(v)) throw new BladHttp(400, "zla_ksywka", "Ksywka musi zawierać literę lub cyfrę.");
  return v.trim();
}

function sprawdzEmail(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || v.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) throw new BladHttp(400, "zly_email", "Nieprawidłowy adres e-mail.");
  return v.trim().toLowerCase();
}

function sprawdzLimit(v: unknown, pole: string): number | null {
  if (v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 500) throw new BladHttp(400, "zly_limit", `${pole}: liczba całkowita od 0 do 500 albo null (wartość domyślna).`);
  return v;
}

function sprawdzRole(v: unknown): "gracz" | "admin" {
  if (v === undefined || v === "gracz") return "gracz";
  if (v === "admin") return "admin";
  throw new BladHttp(400, "zla_rola", "Rola: gracz albo admin.");
}

async function konfliktEmail(env: Env, email: string | null, poza: number | null): Promise<void> {
  if (!email) return;
  const r = await env.DB.prepare("SELECT id FROM osoby WHERE email = ? AND id IS NOT ?").bind(email, poza).first();
  if (r) throw new BladHttp(409, "email_zajety", "Ten adres e-mail jest już przypisany do innej osoby.");
}

export async function listaOsob(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT o.id, o.ksywka, o.email, o.koncowka, o.kod_hash IS NOT NULL AS ma_kod, o.rola, o.aktywny, o.limit_odswiezen, o.limit_kuponow,
            o.znacznik, o.utworzono, o.zmieniono, o.ostatnio_aktywny,
            (SELECT COUNT(*) FROM kupony c WHERE c.osoba_id = o.id) AS kupony,
            (SELECT COUNT(*) FROM sesje s WHERE s.osoba_id = o.id) AS sesje,
            b.zagrane, b.wygrane, b.przegrane, b.bilans
     FROM osoby o
     LEFT JOIN (
       SELECT osoba_id, COUNT(*) AS zagrane, SUM(status = 'wygrany') AS wygrane, SUM(status = 'przegrany') AS przegrane,
              SUM(CASE status WHEN 'wygrany' THEN stawka_j * (1 - podatek) * COALESCE(kurs_efektywny, kurs) - stawka_j
                              WHEN 'zwrot' THEN stawka_j * (1 - podatek) - stawka_j
                              WHEN 'przegrany' THEN -stawka_j ELSE 0 END) AS bilans
       FROM kupony GROUP BY osoba_id
     ) b ON b.osoba_id = o.id
     ORDER BY o.rola = 'apka', o.ksywka COLLATE NOCASE`,
  ).all<Record<string, unknown>>();
  return results.map((r) => ({
    id: r.id as number,
    ksywka: r.ksywka as string,
    email: (r.email as string | null) ?? null,
    kod: r.ma_kod ? podgladKodu(r.ksywka as string, r.koncowka as string) : null,
    rola: r.rola as string,
    systemowe: r.znacznik ?? null,
    aktywny: !!r.aktywny,
    limit_odswiezen: r.limit_odswiezen ?? null,
    limit_kuponow: r.limit_kuponow ?? null,
    utworzono: r.utworzono,
    zmieniono: r.zmieniono ?? null,
    ostatnio_aktywny: r.ostatnio_aktywny ?? null,
    kupony: r.kupony,
    sesje: r.sesje,
    // Wszystkie zapisane kupony (od 2026-12-04 bez podziału na zagrane i zapisane), podatek jak w kuponie.
    zagrane: (r.zagrane as number | null) ?? 0,
    bilans: Math.round(((r.bilans as number | null) ?? 0) * 100) / 100,
    skutecznosc: (r.wygrane as number) + (r.przegrane as number) ? Math.round(((r.wygrane as number) / ((r.wygrane as number) + (r.przegrane as number))) * 10_000) / 10_000 : null,
  }));
}

async function nadajKod(env: Env, id: number, ksywka: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const kod = nowyKodTekst(ksywka);
    const r = await env.DB.prepare("UPDATE OR IGNORE osoby SET kod_hash = ?, koncowka = ? WHERE id = ?").bind(await skrot(kod), kod.slice(-2), id).run();
    if (r.meta.changes) return kod;
  }
  throw new BladHttp(500, "kod", "Nie udało się wygenerować kodu.");
}

export async function utworzOsobe(env: Env, admin: Ktos, d: Record<string, unknown>, teraz: Date) {
  const ksywka = sprawdzKsywke(d.ksywka ?? d.nazwa);
  const email = sprawdzEmail(d.email);
  const rola = sprawdzRole(d.rola);
  const lo = d.limit_odswiezen === undefined ? null : sprawdzLimit(d.limit_odswiezen, "limit_odswiezen");
  const lk = d.limit_kuponow === undefined ? null : sprawdzLimit(d.limit_kuponow, "limit_kuponow");
  const istnieje = await env.DB.prepare("SELECT 1 FROM osoby WHERE ksywka = ? COLLATE NOCASE").bind(ksywka).first();
  if (istnieje) throw new BladHttp(409, "ksywka_zajeta", "Ta ksywka jest już zajęta.");
  await konfliktEmail(env, email, null);
  const r = await env.DB.prepare(
    "INSERT INTO osoby (ksywka, email, rola, limit_odswiezen, limit_kuponow, utworzono) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(ksywka, email, rola, lo, lk, teraz.toISOString())
    .first<{ id: number }>();
  const id = r!.id;
  // Bez e-maila kod jest jedyną drogą logowania, więc powstaje zawsze; z e-mailem tylko na życzenie.
  const kod = !email || d.kod === true ? await nadajKod(env, id, ksywka) : null;
  const zProsby = email ? await env.DB.prepare("DELETE FROM prosby WHERE email = ? RETURNING id").bind(email).first() : null;
  await wpisz(env.DB, admin.id, "admin", `dodano osobę ${ksywka}${zProsby ? " (z prośby)" : ""}`, teraz);
  return { id, ksywka, email, rola, kod };
}

async function osobaDoZmiany(env: Env, id: number): Promise<{ id: number; ksywka: string; znacznik: string | null; email: string | null; kod_hash: string | null }> {
  const r = await env.DB.prepare("SELECT id, ksywka, znacznik, email, kod_hash FROM osoby WHERE id = ?").bind(id).first<{ id: number; ksywka: string; znacznik: string | null; email: string | null; kod_hash: string | null }>();
  if (!r) throw new BladHttp(404, "nie_ma_osoby", "Nie znaleziono osoby.");
  if (r.znacznik === "apka") throw new BladHttp(400, "konto_systemowe", "Konta Apka nie można zmieniać.");
  return r;
}

export async function zmienOsobe(env: Env, admin: Ktos, id: number, d: Record<string, unknown>, teraz: Date): Promise<void> {
  const o = await osobaDoZmiany(env, id);
  const zmiany: [string, unknown][] = [];
  if (d.ksywka !== undefined) zmiany.push(["ksywka", sprawdzKsywke(d.ksywka)]);
  if (d.email !== undefined) {
    const e = sprawdzEmail(d.email);
    await konfliktEmail(env, e, id);
    if (!e && !o.kod_hash && o.znacznik !== "admin-sekret") throw new BladHttp(400, "bez_logowania", "Osoba bez e-maila musi mieć kod dostępu. Najpierw nadaj kod.");
    zmiany.push(["email", e]);
  }
  if (d.rola !== undefined) {
    if (o.znacznik === "admin-sekret") throw new BladHttp(400, "konto_systemowe", "Rola konta z kodem admina jest stała.");
    zmiany.push(["rola", sprawdzRole(d.rola)]);
  }
  if (d.limit_odswiezen !== undefined) zmiany.push(["limit_odswiezen", sprawdzLimit(d.limit_odswiezen, "limit_odswiezen")]);
  if (d.limit_kuponow !== undefined) zmiany.push(["limit_kuponow", sprawdzLimit(d.limit_kuponow, "limit_kuponow")]);
  if (!zmiany.length) throw new BladHttp(400, "brak_zmian", "Brak zmian. Dostępne pola: ksywka, email, rola, limit_odswiezen, limit_kuponow.");
  zmiany.push(["zmieniono", teraz.toISOString()]);
  try {
    await env.DB.prepare(`UPDATE osoby SET ${zmiany.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...zmiany.map(([, v]) => v), id).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new BladHttp(409, "konflikt", "Ksywka lub e-mail są już zajęte.");
    throw e;
  }
  await wpisz(env.DB, admin.id, "admin", `zmieniono osobę ${o.ksywka}: ${zmiany.map(([k]) => k).filter((k) => k !== "zmieniono").join(", ")}`, teraz);
}

export async function zablokuj(env: Env, admin: Ktos, id: number, blokada: boolean, teraz: Date): Promise<void> {
  const o = await osobaDoZmiany(env, id);
  if (o.znacznik === "admin-sekret") throw new BladHttp(400, "konto_systemowe", "Konta z kodem admina nie można zablokować.");
  await env.DB.batch([
    env.DB.prepare("UPDATE osoby SET aktywny = ?, zmieniono = ? WHERE id = ?").bind(blokada ? 0 : 1, teraz.toISOString(), id),
    ...(blokada ? [env.DB.prepare("DELETE FROM sesje WHERE osoba_id = ?").bind(id)] : []),
    ...wpisy(env.DB, admin.id, "admin", `${blokada ? "zablokowano" : "odblokowano"} ${o.ksywka}`, teraz),
  ]);
}

/** Reset dostępu: wylogowanie ze wszystkich urządzeń i nowy kod (jeśli osoba miała kod). */
export async function resetDostepu(env: Env, admin: Ktos, id: number, teraz: Date): Promise<{ kod: string | null; sesje: number }> {
  const o = await osobaDoZmiany(env, id);
  const r = await env.DB.prepare("DELETE FROM sesje WHERE osoba_id = ?").bind(id).run();
  const kod = o.kod_hash ? await nadajKod(env, id, o.ksywka) : null;
  await wpisz(env.DB, admin.id, "admin", `reset dostępu ${o.ksywka}`, teraz);
  return { kod, sesje: r.meta.changes };
}

export async function nowyKodOsoby(env: Env, admin: Ktos, id: number, teraz: Date): Promise<string> {
  const o = await osobaDoZmiany(env, id);
  if (o.znacznik === "admin-sekret") throw new BladHttp(400, "konto_systemowe", "Kod admina ustawia się w sekrecie BRAMKA_KOD_ADMINA.");
  const kod = await nadajKod(env, id, o.ksywka);
  await wpisz(env.DB, admin.id, "admin", `nowy kod dla ${o.ksywka}`, teraz);
  return kod;
}

export async function usunKod(env: Env, admin: Ktos, id: number, teraz: Date): Promise<void> {
  const o = await osobaDoZmiany(env, id);
  if (!o.email) throw new BladHttp(400, "bez_logowania", "Osoba bez e-maila musi mieć kod dostępu.");
  await env.DB.prepare("UPDATE osoby SET kod_hash = NULL, koncowka = '', zmieniono = ? WHERE id = ?").bind(teraz.toISOString(), id).run();
  await wpisz(env.DB, admin.id, "admin", `usunięto kod ${o.ksywka}`, teraz);
}

// ---------- Prośby o dostęp ----------

export async function listaProsb(env: Env) {
  const { results } = await env.DB.prepare("SELECT id, email, imie, status, proby, utworzono, ostatnio FROM prosby ORDER BY status, ostatnio DESC").all();
  return results;
}

export async function akceptujProsbe(env: Env, admin: Ktos, id: number, d: Record<string, unknown>, teraz: Date) {
  const p = await env.DB.prepare("SELECT email, imie FROM prosby WHERE id = ?").bind(id).first<{ email: string; imie: string | null }>();
  if (!p) throw new BladHttp(404, "nie_ma_prosby", "Nie znaleziono prośby.");
  return utworzOsobe(env, admin, { ...d, ksywka: d.ksywka ?? p.imie?.split(" ")[0] ?? p.email.split("@")[0], email: p.email }, teraz);
}

export async function odrzucProsbe(env: Env, admin: Ktos, id: number, teraz: Date): Promise<void> {
  const r = await env.DB.prepare("UPDATE prosby SET status = 'odrzucona' WHERE id = ? RETURNING email").bind(id).first();
  if (!r) throw new BladHttp(404, "nie_ma_prosby", "Nie znaleziono prośby.");
  await wpisz(env.DB, admin.id, "admin", "odrzucono prośbę o dostęp", teraz);
}

export async function usunProsbe(env: Env, id: number): Promise<void> {
  const r = await env.DB.prepare("DELETE FROM prosby WHERE id = ?").bind(id).run();
  if (!r.meta.changes) throw new BladHttp(404, "nie_ma_prosby", "Nie znaleziono prośby.");
}
