import { chwilaPL, dzienPL, godzinaPL, minutMiedzy, polnocPL } from "./czas";
import type { Ustawienia } from "./ustawienia";

/** Mecz z listy typów, o którym bramka musi wiedzieć do podpowiedzi „czy warto”. */
export interface MeczSwiezosci {
  id: string;
  nazwa: string;
  start_utc: string;
  sklady: boolean;
}

/** Co bramka wie o danych z ostatniego przebiegu (interfejs z Etapem 2, opis w gateway/README.md). */
export interface StanDanych {
  dane_utc: string | null;
  migawka_dzien: string | null;
  mecze: MeczSwiezosci[] | null;
  zrodlo: "swiezosc.json" | "przebieg.json" | "brak";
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
      mecze.push({ id: String(mm.id ?? ""), nazwa: String(mm.nazwa ?? "mecz"), start_utc: start, sklady: mm.sklady === true });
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

/** Stan danych z publicznych plików Etapu 2, z pamięcią podręczną na 60 s. */
export async function stanDanych(f: Fetch, daneUrl: string, pamiec: Map<string, unknown>, teraz: Date): Promise<StanDanych> {
  const wpis = pamiec.get("stan-danych") as { do: number; stan: StanDanych } | undefined;
  if (wpis && wpis.do > teraz.getTime()) return wpis.stan;
  const baza = daneUrl.endsWith("/") ? daneUrl : `${daneUrl}/`;
  const stan =
    czytajSwiezosc(await pobierzJson(f, `${baza}swiezosc.json`)) ??
    czytajPrzebieg(await pobierzJson(f, `${baza}przebieg.json`)) ?? { dane_utc: null, migawka_dzien: null, mecze: null, zrodlo: "brak" as const };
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
  tekst: string;
  powody: string[];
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
      ? `Przebieg ruszył ${minut(wiek)} temu i jeszcze trwa. Przycisk wczyta nowe dane bez zużycia limitu.`
      : `Dane mają ${minut(wiek)}. Przycisk wczyta je bez zużycia limitu.`;
    return { ocena: "nie_warto", tekst, powody: [tekst], ...baza };
  }

  const dzis = dzienPL(teraz);
  const powody: string[] = [];
  if (!swiezosc) powody.push("brak informacji o danych");
  else if (wiek! > u.prog_warto_h * 60) powody.push(`od ostatniego odświeżenia minęło ${minut(wiek!)}`);
  if (dane && dzienPL(dane) < dzis) powody.push("dane są z poprzedniego dnia");
  if (w.migawka_dzien !== null && w.migawka_dzien < dzis && godzinaPL(teraz) >= "05:00") {
    powody.push("nie ma jeszcze dzisiejszej porannej migawki kursów");
  }
  const bezSkladow = (w.mecze ?? []).filter((m) => !m.sklady);
  for (const m of bezSkladow) {
    const doStartu = minutMiedzy(teraz, new Date(m.start_utc));
    if (doStartu > 0 && doStartu <= u.prog_sklady_min) powody.push(`składy na ${m.nazwa} (start ${godzinaPL(new Date(m.start_utc))})`);
  }
  if (powody.length) {
    return { ocena: "warto", tekst: `Warto: ${powody.join("; ")}.`, powody, ...baza };
  }

  // „Można”: najbliższy dobry moment.
  const kandydaci: { kiedy: Date; powod: string }[] = [];
  if (swiezosc) kandydaci.push({ kiedy: new Date(swiezosc.getTime() + u.prog_warto_h * 3_600_000), powod: `minie ${u.prog_warto_h} h od odświeżenia` });
  if (dane) kandydaci.push({ kiedy: polnocPL(dane), powod: "nowy dzień" });
  if (w.migawka_dzien !== null && w.migawka_dzien < dzis) kandydaci.push({ kiedy: chwilaPL(dzis, "05:00"), powod: "poranna migawka kursów" });
  for (const m of bezSkladow) {
    const start = new Date(m.start_utc);
    if (start > teraz) kandydaci.push({ kiedy: new Date(start.getTime() - u.sklady_przed_min * 60_000), powod: `składy na ${m.nazwa}` });
  }
  const przyszli = kandydaci.filter((k) => k.kiedy > teraz).sort((a, b) => a.kiedy.getTime() - b.kiedy.getTime());
  const najblizszy = przyszli[0];
  if (!najblizszy) {
    return { ocena: "mozna", tekst: "Można odświeżyć, ale nic pilnego się nie zmieni.", powody: [], ...baza };
  }
  const godz = godzinaPL(najblizszy.kiedy);
  const jutro = dzienPL(najblizszy.kiedy) !== dzis ? " jutro" : "";
  return {
    ocena: "mozna",
    tekst: `Można, ale warto${jutro} po ${godz} (${najblizszy.powod}).`,
    powody: [],
    ...baza,
    warto_po: najblizszy.kiedy.toISOString(),
    warto_po_godzina: godz,
  };
}
