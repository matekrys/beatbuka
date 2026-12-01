import { chwilaPL, dzienPL, godzinaPL, minutMiedzy, polnocPL } from "./czas";
import type { Ustawienia } from "./ustawienia";

/** Mecz z listy typów, o którym bramka musi wiedzieć do podpowiedzi „czy warto”. */
export interface MeczSwiezosci {
  id: string;
  nazwa: string;
  start_utc: string;
}

/** Co bramka wie o danych z ostatniego przebiegu (interfejs z Etapem 2, opis w gateway/README.md). */
export interface StanDanych {
  dane_utc: string | null;
  migawka_dzien: string | null;
  mecze: MeczSwiezosci[] | null;
  zrodlo: "swiezosc.json" | "przebieg.json" | "brak";
  /** Budżet API-Football po ostatnim przebiegu (z przebieg.json); null = brak danych. */
  api_football?: BudzetApiFootball | null;
}

/** Każdy przebieg zostawia 10 zapytań rezerwy na rozliczenia (Etap 2, beatbuka/limity.py). */
export const REZERWA_API_FOOTBALL = 10;

export interface BudzetApiFootball {
  zuzyte: number;
  limit: number;
  rezerwa: number;
  dostepne: number; // ile zapytań o statystyki może zrobić następny przebieg
  dzien_utc: string; // API-Football zeruje licznik o północy UTC
}

export function budzetApiFootball(przebieg: unknown, teraz: Date): BudzetApiFootball | null {
  if (!przebieg || typeof przebieg !== "object") return null;
  const o = przebieg as Record<string, unknown>;
  const a = o.apif as Record<string, unknown> | undefined;
  const czas = isoLubNull(o.czas_utc);
  if (!a || !czas || typeof a.limit_dzienny !== "number" || typeof a.limit_po !== "number") return null;
  const dzien = czas.slice(0, 10);
  const dzis = teraz.toISOString().slice(0, 10);
  const zuzyte = dzien === dzis ? a.limit_po : 0;
  return { zuzyte, limit: a.limit_dzienny, rezerwa: REZERWA_API_FOOTBALL, dostepne: Math.max(a.limit_dzienny - zuzyte - REZERWA_API_FOOTBALL, 0), dzien_utc: dzis };
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const PAMIEC_MS = 60_000;

function isoLubNull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function dzienLubNull(v: unknown): string | null {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

export function czytajSwiezosc(d: unknown): StanDanych | null {
  if (!d || typeof d !== "object") return null;
  const o = d as Record<string, unknown>;
  const dane_utc = isoLubNull(o.dane_utc);
  if (!dane_utc) return null;
  const mecze: MeczSwiezosci[] = [];
  if (Array.isArray(o.mecze)) {
    for (const m of o.mecze) {
      if (!m || typeof m !== "object") continue;
      const mm = m as Record<string, unknown>;
      const start = isoLubNull(mm.start_utc);
      if (!start) continue;
      mecze.push({ id: String(mm.id ?? ""), nazwa: String(mm.nazwa ?? "mecz"), start_utc: start });
    }
  }
  return { dane_utc, migawka_dzien: dzienLubNull(o.migawka_dzien), mecze: Array.isArray(o.mecze) ? mecze : null, zrodlo: "swiezosc.json" };
}

export function czytajPrzebieg(d: unknown): StanDanych | null {
  if (!d || typeof d !== "object") return null;
  const o = d as Record<string, unknown>;
  const dane_utc = isoLubNull(o.czas_utc);
  if (!dane_utc) return null;
  const op = o.oddspapi as Record<string, unknown> | undefined;
  const migawka_dzien = op && op.status === "zrobiona" ? dzienPL(new Date(dane_utc)) : null;
  return { dane_utc, migawka_dzien, mecze: null, zrodlo: "przebieg.json" };
}

async function pobierzJson(f: Fetch, url: string): Promise<unknown | null> {
  try {
    const r = await f(url, { headers: { "User-Agent": "beatbuka-bramka" }, cf: { cacheTtl: 60 } } as RequestInit);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/**
 * Stan danych z publicznych plików, z pamięcią podręczną na 60 s.
 * `daneUrl` = adresy oddzielone przecinkami; wygrywa najświeższy `swiezosc.json`, a gdy go nie ma, `przebieg.json`.
 */
export async function stanDanych(f: Fetch, daneUrl: string, pamiec: Map<string, unknown>, teraz: Date): Promise<StanDanych> {
  const wpis = pamiec.get("stan-danych") as { do: number; stan: StanDanych } | undefined;
  if (wpis && wpis.do > teraz.getTime()) return wpis.stan;
  const bazy = daneUrl
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => (b.endsWith("/") ? b : `${b}/`));
  const najswiezszy = (lista: (StanDanych | null)[]) =>
    lista.filter((x): x is StanDanych => !!x).sort((a, b) => (b.dane_utc ?? "").localeCompare(a.dane_utc ?? ""))[0] ?? null;
  const [swiezosci, przebiegi] = await Promise.all([
    Promise.all(bazy.map(async (b) => czytajSwiezosc(await pobierzJson(f, `${b}swiezosc.json`)))),
    Promise.all(bazy.map((b) => pobierzJson(f, `${b}przebieg.json`))),
  ]);
  const przebieg = przebiegi
    .filter((p) => czytajPrzebieg(p))
    .sort((a, b) => czytajPrzebieg(b)!.dane_utc!.localeCompare(czytajPrzebieg(a)!.dane_utc!))[0];
  const stan: StanDanych = {
    ...(najswiezszy(swiezosci) ??
      najswiezszy(przebiegi.map(czytajPrzebieg)) ?? { dane_utc: null, migawka_dzien: null, mecze: null, zrodlo: "brak" as const }),
    api_football: budzetApiFootball(przebieg, teraz),
  };
  pamiec.set("stan-danych", { do: teraz.getTime() + PAMIEC_MS, stan });
  return stan;
}

export function wyczyscPamiec(pamiec: Map<string, unknown>): void {
  pamiec.delete("stan-danych");
}

// ---------- Podpowiedź „czy warto odświeżyć” ----------

export type Ocena = "warto" | "nie_warto" | "mozna";

export interface Podpowiedz {
  ocena: Ocena;
  /** Kod komunikatu do podmiany na tekst strony: dane_aktualne, aktualizacja_w_toku, zalecane, mozliwe, mozliwe_bez_zmian. */
  kod: string;
  tekst: string;
  powody: string[];
  /** Kody powodów (równoległe do `powody`): brak_danych, ponad_prog_h, dane_z_wczoraj, brak_migawki, mecz_wkrotce. */
  powody_kody: string[];
  warto_po: string | null; // ISO, tylko dla „mozna”
  warto_po_godzina: string | null; // HH:MM w Polsce
  swiezosc_utc: string | null; // od kiedy liczymy świeżość
  wiek_min: number | null;
  w_toku: boolean;
}

export interface WejsciePodpowiedzi {
  teraz: Date;
  dane_utc: string | null;
  ostatnie_uruchomienie: string | null; // ostatnie udane uruchomienie z przycisku
  migawka_dzien: string | null;
  mecze: MeczSwiezosci[] | null;
  u: Ustawienia;
}

function minut(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Reguły z dokumentu projektu („Czy warto odświeżyć”, rev. 41):
 * warto: > 3 h od odświeżenia; mecz z listy typów w ciągu 90 min, a dane starsze niż 60 min;
 * po północy dane z poprzedniego dnia; brak dzisiejszej porannej migawki OddsPapi (po 5:00).
 * nie warto: dane młodsze niż 30 min (przycisk wczytuje je bez limitu). W pozostałych: można + najbliższy dobry moment.
 */
export function podpowiedz(w: WejsciePodpowiedzi): Podpowiedz {
  const { teraz, u } = w;
  const dane = w.dane_utc ? new Date(w.dane_utc) : null;
  const uruch = w.ostatnie_uruchomienie ? new Date(w.ostatnie_uruchomienie) : null;
  const swiezosc = dane && uruch ? (dane > uruch ? dane : uruch) : (dane ?? uruch);
  const wiek = swiezosc ? Math.max(minutMiedzy(swiezosc, teraz), 0) : null;
  const w_toku = !!uruch && minutMiedzy(uruch, teraz) < u.w_toku_min && (!dane || dane < uruch);
  const baza = { swiezosc_utc: swiezosc?.toISOString() ?? null, wiek_min: wiek, w_toku, warto_po: null, warto_po_godzina: null };

  if (wiek !== null && wiek < u.prog_swieze_min) {
    const tekst = w_toku
      ? `Aktualizacja w toku (uruchomiona ${minut(wiek)} temu). Odświeżenie nie wykorzysta limitu.`
      : `Dane aktualne (${minut(wiek)}). Odświeżenie nie wykorzysta limitu.`;
    return { ocena: "nie_warto", kod: w_toku ? "aktualizacja_w_toku" : "dane_aktualne", tekst, powody: [tekst], powody_kody: [], ...baza };
  }

  const dzis = dzienPL(teraz);
  const powody: string[] = [];
  const powody_kody: string[] = [];
  const dodaj = (kod: string, tekst: string) => {
    powody_kody.push(kod);
    powody.push(tekst);
  };
  if (!swiezosc) dodaj("brak_danych", "brak informacji o aktualności danych");
  else if (wiek! > u.prog_warto_h * 60) dodaj("ponad_prog_h", `ostatnia aktualizacja ${minut(wiek!)} temu`);
  if (dane && dzienPL(dane) < dzis) dodaj("dane_z_wczoraj", "dane z poprzedniego dnia");
  if (w.migawka_dzien !== null && w.migawka_dzien < dzis && godzinaPL(teraz) >= "05:00") dodaj("brak_migawki", "brak dzisiejszych kursów porównawczych");
  const mecze = (w.mecze ?? []).filter((m) => new Date(m.start_utc) > teraz).sort((a, b) => a.start_utc.localeCompare(b.start_utc));
  if (wiek === null || wiek > u.prog_dane_przed_meczem_min) {
    for (const m of mecze) {
      if (minutMiedzy(teraz, new Date(m.start_utc)) <= u.prog_mecz_min) dodaj("mecz_wkrotce", `aktualne kursy przed meczem ${m.nazwa} (${godzinaPL(new Date(m.start_utc))})`);
    }
  }
  if (powody.length) {
    return { ocena: "warto", kod: "zalecane", tekst: `Zalecane odświeżenie: ${powody.join("; ")}.`, powody, powody_kody, ...baza };
  }

  // „Można”: najbliższy dobry moment.
  const kandydaci: { kiedy: Date; powod: string }[] = [];
  if (swiezosc) kandydaci.push({ kiedy: new Date(swiezosc.getTime() + u.prog_warto_h * 3_600_000), powod: `${u.prog_warto_h} h od ostatniej aktualizacji` });
  if (dane) kandydaci.push({ kiedy: polnocPL(dane), powod: "nowy dzień" });
  if (w.migawka_dzien !== null && w.migawka_dzien < dzis) kandydaci.push({ kiedy: chwilaPL(dzis, "05:00"), powod: "poranne kursy porównawcze" });
  for (const m of mecze) {
    const start = new Date(m.start_utc);
    const odMeczu = start.getTime() - u.prog_mecz_min * 60_000;
    const odDanych = swiezosc ? swiezosc.getTime() + u.prog_dane_przed_meczem_min * 60_000 : 0;
    const kiedy = new Date(Math.max(odMeczu, odDanych));
    if (kiedy < start) kandydaci.push({ kiedy, powod: `aktualne kursy przed meczem ${m.nazwa}` });
  }
  const przyszli = kandydaci.filter((k) => k.kiedy > teraz).sort((a, b) => a.kiedy.getTime() - b.kiedy.getTime());
  const najblizszy = przyszli[0];
  if (!najblizszy) return { ocena: "mozna", kod: "mozliwe_bez_zmian", tekst: "Odświeżenie możliwe. Brak istotnych zmian do pobrania.", powody: [], powody_kody: [], ...baza };
  const godz = godzinaPL(najblizszy.kiedy);
  const jutro = dzienPL(najblizszy.kiedy) !== dzis ? " jutro" : "";
  return {
    ocena: "mozna",
    kod: "mozliwe",
    tekst: `Odświeżenie możliwe. Zalecane${jutro} po ${godz} (${najblizszy.powod}).`,
    powody: [],
    powody_kody: [],
    ...baza,
    warto_po: najblizszy.kiedy.toISOString(),
    warto_po_godzina: godz,
  };
}
