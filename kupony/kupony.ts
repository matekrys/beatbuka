// Składanie kuponów (Etap 5). Bez zależności poza symulatorem Etapu 3: działa w przeglądarce (Web Worker)
// i w Node (`node --experimental-strip-types kupony/cli.ts`), więc kupony apki i strona liczą to samo.
//
// Cel: najwyższa łączna szansa przy kursie łącznym w przedziale. Value (bez podatku) rozstrzyga remisy.
// Zdarzenia z różnych meczów: iloczyn pewności. Kilka zdarzeń z jednego meczu (betbuilder): pewności
// poprawione o zależność zmierzoną na wspólnej próbce symulatora (wzór z docs/kontrakty/typy.md).
import { rozlicz, symuluj, type Rozklad, type Wspolne, type Zdarzenie } from "../symulator/symulator.ts";

export const WERSJA = 1;

// ------------------------------------------------------------------ dane wejściowe

export interface RynekK {
  stat: string;
  zakres: string;
  podmiot: string;
  typ: string;
  grupa?: string;
  nazwa?: string;
}
export interface MeczK {
  id: string;
  liga: string;
  start_utc: string;
  gospodarz: string;
  gosc: string;
  symulator: Record<string, Rozklad> | null;
}
/** Zdarzenie w pliku kupony.json: [mecz (indeks), rynek, wybór, linia, kurs, combinable, pewność, value, flagi, etykieta]. */
export type WierszK = [number, number, string, number | null, number, 0 | 1, number, number, string[], string];

export interface WejscieK {
  format: 1;
  wygenerowano: string | null;
  rynki: Record<string, RynekK>;
  symulator: Wspolne | null;
  mecze: MeczK[];
  zdarzenia: WierszK[];
}

/** Flagi, przy których zdarzenie nigdy nie trafia do kuponu (decyzje autora, 2026-12-02). */
export const FLAGI_WYKLUCZONE = ["podejrzane", "brak_statystyk", "mala_proba"];
/** Kupony tylko ze zdarzeń z rzeczywistą historią: co najmniej tyle meczów z ostatnich 10 każdej drużyny. */
export const MIN_HISTORII = 5;
/** Domyślna minimalna pewność zdarzenia w kuponie (decyzja autora, 2026-12-02). */
export const MIN_PEWNOSC = 0.7;

/** Czy pokrycia (kontrakt Etapu 3, int[14]) mają historię obu drużyn: n z ostatnich 10 ≥ MIN_HISTORII. */
export function maHistorie(pokrycia: unknown): boolean {
  return Array.isArray(pokrycia) && pokrycia.length >= 14 && pokrycia[3] >= MIN_HISTORII && pokrycia[9] >= MIN_HISTORII;
}

/**
 * typy.json (kontrakt Etapu 3) → odchudzone wejście algorytmu. Zostają zdarzenia, które w ogóle mogą
 * trafić do kuponu: z pewnością, bez zwrotu (linie x,5), bez flag wykluczających, z kursem > 1,01
 * z value (bez podatku) co najmniej −5% i z historią obu drużyn (pokrycia: n ≥ 5 z ostatnich 10 każdej drużyny,
 * czyli bez „Brak historii”, np. rynków połowy szacowanych z całego meczu). Backtest: wymagajHistorii = false.
 */
export function wejscieZTypow(t: any, opcje: { minValue?: number; wymagajHistorii?: boolean } = {}): WejscieK {
  const minValue = opcje.minValue ?? MIN_VALUE;
  const wymagajHistorii = opcje.wymagajHistorii ?? true;
  const kol: string[] = t.kolumny_typu;
  const i = (n: string) => kol.indexOf(n);
  const [iR, iW, iL, iK, iC, iP, iV, iZ, iF, iE, iPk] = ["rynek", "wybor", "linia", "kurs", "combinable", "pewnosc", "value", "zwrot", "flagi", "etykieta", "pokrycia"].map(i);
  const rynki: Record<string, RynekK> = {};
  const mecze: MeczK[] = [];
  const zdarzenia: WierszK[] = [];
  for (const m of t.mecze ?? []) {
    let dodane = 0;
    for (const x of m.typy ?? []) {
      const p = x[iP];
      const r = t.rynki?.[String(x[iR])];
      if (p == null || !r || !(x[iK] > 1.01) || (x[iZ] ?? 0) > 1e-6) continue;
      const flagi: string[] = Array.isArray(x[iF]) ? x[iF] : [];
      if (flagi.some((f) => FLAGI_WYKLUCZONE.includes(f))) continue;
      if (wymagajHistorii && !maHistorie(x[iPk])) continue;
      const value = x[iV] ?? p * x[iK] - 1;
      if (value < minValue - 1e-9) continue;
      rynki[String(x[iR])] ??= { stat: r.stat, zakres: r.zakres, podmiot: r.podmiot, typ: r.typ, grupa: r.grupa, nazwa: r.nazwa };
      zdarzenia.push([mecze.length, x[iR], x[iW], x[iL] ?? null, x[iK], x[iC] ? 1 : 0, p, Math.round(value * 1000) / 1000, flagi, x[iE] ?? ""]);
      dodane++;
    }
    if (dodane) {
      mecze.push({ id: String(m.id), liga: m.liga, start_utc: m.start_utc, gospodarz: m.gospodarz, gosc: m.gosc, symulator: m.symulator ?? null });
    }
  }
  return { format: 1, wygenerowano: t.wygenerowano ?? null, rynki, symulator: t.symulator ?? null, mecze, zdarzenia };
}

// ------------------------------------------------------------------ filtr i wynik

export interface Filtr {
  /** Kurs łączny od (włącznie). */
  od: number;
  /** Kurs łączny do (włącznie); null = bez górnej granicy (przedział 100+). */
  do: number | null;
  /** Okno startu meczów (ISO UTC). Mecz musi startować po `teraz`. */
  okno: { od: string; do: string };
  ligi?: string[] | null;
  /** Grupy rynków z kontraktu: wynik, gole, rozne, kartki, strzaly, celne, faule, spalone, obrony. */
  grupy?: string[] | null;
  maksZdarzen?: number | null;
  minPewnosc?: number | null;
  /** Tylko zdarzenia z value > 0 (bez podatku). */
  tylkoValue?: boolean;
  /** Próg value pojedynczego zdarzenia (spec: −5%). */
  minValue?: number;
  /** Kupony apki: bez zdarzeń z flagą brak_rynku. */
  bezBrakuRynku?: boolean;
  /** Czy wolno łączyć kilka zdarzeń z jednego meczu (betbuilder). Kupony apki: nie. */
  betbuilder?: boolean;
}

export interface Opcje {
  szerokosc?: number;
  losowania?: number;
  naMecz?: number;
  kandydatow?: number;
  maksNaMecz?: number;
  alternatyw?: number;
}
const DOMYSLNE: Required<Opcje> = { szerokosc: 200, losowania: 4096, naMecz: 30, kandydatow: 700, maksNaMecz: 4, alternatyw: 2 };
export const MAKS_ZDARZEN = 20;
export const MIN_VALUE = -0.05;

export interface ZdarzenieKuponu {
  /** Indeks w WejscieK.zdarzenia. */
  i: number;
  mecz: string;
  rynek: number;
  wybor: string;
  linia: number | null;
  kurs: number;
  pewnosc: number;
  value: number;
  flagi: string[];
  etykieta: string;
  combinable: boolean;
}
export interface MeczKuponu {
  id: string;
  liga: string;
  start_utc: string;
  gospodarz: string;
  gosc: string;
  zdarzenia: ZdarzenieKuponu[];
  /** Kilka zdarzeń z meczu: betbuilder z kursem orientacyjnym. */
  betbuilder: boolean;
  /** Iloczyn kursów zdarzeń meczu. */
  iloczyn: number;
  /** Kurs meczu na kuponie: zwykły kurs albo orientacyjny kurs betbuildera. */
  kurs: number;
  szansa: number;
  /** Betbuilder: P(razem) / Π P(każde) z symulacji; zwykłe zdarzenie: 1. */
  wspolczynnik: number;
}
export interface Kupon {
  kurs: number;
  szansa: number;
  /** szansa × kurs − 1 (bez podatku). */
  value: number;
  zdarzen: number;
  betbuilder: boolean;
  mecze: MeczKuponu[];
  /** Klucz do porównań: posortowane indeksy zdarzeń. */
  klucz: string;
}
export interface WynikK {
  kupony: Kupon[];
  /** Ile zdarzeń (z ilu meczów) przeszło filtry, ilu kandydatów weszło do przeszukiwania. */
  zdarzen: number;
  kandydatow: number;
  meczow: number;
  symulacji: number;
  czas_ms: number;
}

// ------------------------------------------------------------------ wykluczenia w meczu

const RODZINA: Record<string, string> = {
  "1x2": "wynik", podwojna: "wynik", dnb: "wynik", handicap_eur: "wynik", handicap_azj: "wynik", dokladny: "wynik",
  polowa_mecz: "wynik", wygra_do_zera: "wynik", ou: "liczba", multi: "liczba", kazda_pow: "liczba",
};
/** Jedno zdarzenie na rodzinę rynku w meczu (1 i 1X, powyżej 1,5 i powyżej 2,5, powyżej 2,5 i poniżej 1,5). */
export function rodzina(r: RynekK): string {
  const rodz = RODZINA[r.typ] ?? r.typ;
  // polowa_mecz i ktora_polowa obejmują cały mecz i połowę naraz: zakres nie rozdziela rodziny
  const zakres = r.typ === "polowa_mecz" ? "*" : r.zakres;
  const podmiot = rodz === "wynik" ? "*" : r.podmiot;
  return `${r.stat}|${zakres}|${podmiot}|${rodz}`;
}

const popcnt = (x: number) => {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};
function licz(maski: Uint32Array[]): number {
  let n = 0;
  const a = maski[0]!;
  for (let w = 0; w < a.length; w++) {
    let x = a[w]!;
    for (let j = 1; j < maski.length && x; j++) x &= maski[j]![w]!;
    n += popcnt(x);
  }
  return n;
}

/** Ziarno próbki meczu: z id, żeby ten sam mecz dawał zawsze tę samą próbkę (przeglądarka = Node). */
export function ziarnoMeczu(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return h || 1;
}

/** Próbki symulatora: jedna na mecz, maski trafień zdarzeń liczone leniwie. Można trzymać między wywołaniami. */
export class Probki {
  private probki = new Map<number, ReturnType<typeof symuluj> | null>();
  private maski = new Map<number, Uint32Array | null>();
  symulacji = 0;
  private we: WejscieK;
  private losowania: number;
  constructor(we: WejscieK, losowania: number = DOMYSLNE.losowania) {
    this.we = we;
    this.losowania = losowania;
  }

  private probka(m: number) {
    if (!this.probki.has(m)) {
      const mecz = this.we.mecze[m]!;
      const ok = mecz.symulator && this.we.symulator && Object.keys(mecz.symulator).length;
      this.probki.set(m, ok ? symuluj(mecz.symulator!, this.we.symulator!, this.losowania, ziarnoMeczu(mecz.id)) : null);
      if (ok) this.symulacji++;
    }
    return this.probki.get(m)!;
  }

  /** Maska trafień zdarzenia na próbce meczu; null = nie da się go zasymulować (brak statystyki w modelu meczu). */
  maska(i: number): Uint32Array | null {
    if (this.maski.has(i)) return this.maski.get(i)!;
    const w = this.we.zdarzenia[i]!;
    const r = this.we.rynki[String(w[1])];
    const mecz = this.we.mecze[w[0]]!;
    let wynik: Uint32Array | null = null;
    if (r && mecz.symulator && mecz.symulator[r.stat === "kartki_sb" ? "kartki" : r.stat]) {
      const pr = this.probka(w[0]);
      if (pr) {
        const z: Zdarzenie = { statystyka: r.stat, zakres: r.zakres as Zdarzenie["zakres"], podmiot: r.podmiot as Zdarzenie["podmiot"], typ: r.typ, wybor: w[2], linia: w[3] };
        wynik = new Uint32Array(Math.ceil(pr.length / 32));
        let traf = 0;
        let reczne = false;
        for (let s = 0; s < pr.length; s++) {
          const x = rozlicz(z, pr[s]!);
          if (x === "RECZNIE") { reczne = true; break; }
          if (x === "W" || x === "PW") { wynik[s >>> 5]! |= 1 << (s & 31); traf++; }
        }
        if (reczne || traf === 0) wynik = null;
      }
    }
    this.maski.set(i, wynik);
    return wynik;
  }
  get n() {
    return this.losowania;
  }
}

/** Łączna szansa i kurs zdarzeń z jednego meczu. null = połączenie niedozwolone. */
export function grupaMeczu(we: WejscieK, probki: Probki, idx: number[]): { szansa: number; kurs: number; iloczyn: number; wsp: number } | null {
  const w = idx.map((i) => we.zdarzenia[i]!);
  const iloczyn = w.reduce((a, x) => a * x[4], 1);
  const pIl = w.reduce((a, x) => a * x[6], 1);
  if (idx.length === 1) return { szansa: pIl, kurs: iloczyn, iloczyn, wsp: 1 };
  const maski = idx.map((i) => probki.maska(i));
  if (maski.some((m) => !m)) return null;
  const n = probki.n;
  const pKazde = maski.map((m) => licz([m!]) / n);
  const razem = licz(maski as Uint32Array[]);
  if (razem < 10) return null; // wykluczają się (albo prawie)
  // para pokrywająca się: jedno prawie zawsze wynika z drugiego (powyżej 1,5 i powyżej 0,5 drużyny itp.)
  for (let a = 0; a < maski.length; a++) {
    for (let b = a + 1; b < maski.length; b++) {
      const ab = licz([maski[a]!, maski[b]!]) / n;
      if (ab >= 0.99 * Math.min(pKazde[a]!, pKazde[b]!)) return null;
    }
  }
  const wsp = razem / n / pKazde.reduce((a, x) => a * x, 1);
  const szansa = Math.min(pIl * wsp, Math.min(...w.map((x) => x[6])));
  // kurs orientacyjny: iloczyn kursów poprawiony o zależność (value betbuildera = Π value zdarzeń)
  return { szansa, kurs: (iloczyn * pIl) / szansa, iloczyn, wsp };
}

// ------------------------------------------------------------------ przeszukiwanie

interface Stan {
  idx: number[]; // rosnąco wg pozycji na liście kandydatów
  poz: number; // ostatnia pozycja kandydata
  lnK: number;
  lnP: number;
  mecze: Map<number, number[]>; // mecz -> indeksy zdarzeń
  rodziny: Set<string>;
}

interface Potomek {
  s: Stan;
  p: number;
  i: number;
  lnK: number;
  lnP: number;
  rodzina: string;
  klucz: string;
}

export function filtrujZdarzenia(we: WejscieK, f: Filtr, teraz: Date): number[] {
  const od = Math.max(Date.parse(f.okno.od), teraz.getTime());
  const do_ = Date.parse(f.okno.do);
  const okMecz = we.mecze.map((m) => {
    const t = Date.parse(m.start_utc);
    return t > od && t <= do_ && (!f.ligi?.length || f.ligi.includes(m.liga));
  });
  const minV = f.tylkoValue ? 1e-9 : (f.minValue ?? MIN_VALUE);
  const minP = f.minPewnosc ?? 0;
  const out: number[] = [];
  we.zdarzenia.forEach((w, i) => {
    if (!okMecz[w[0]] || w[6] < minP || w[7] < minV) return;
    if (f.bezBrakuRynku && w[8].includes("brak_rynku")) return;
    if (w[8].some((x) => FLAGI_WYKLUCZONE.includes(x))) return;
    const r = we.rynki[String(w[1])];
    if (!r) return;
    if (f.grupy?.length && !f.grupy.includes(r.grupa ?? "")) return;
    out.push(i);
  });
  return out;
}

/** Sprawność zdarzenia: ile ln szansy kosztuje ln kursu (mniej = lepiej; 1 = kurs uczciwy). */
const sprawnosc = (w: WierszK) => -Math.log(w[6]) / Math.log(w[4]);

function porownaj(we: WejscieK, a: number, b: number) {
  const wa = we.zdarzenia[a]!;
  const wb = we.zdarzenia[b]!;
  return sprawnosc(wa) - sprawnosc(wb) || wb[6] - wa[6] || a - b;
}

function kandydaci(we: WejscieK, idx: number[], o: Required<Opcje>): number[] {
  const poMeczu = new Map<number, number[]>();
  for (const i of idx) {
    const m = we.zdarzenia[i]![0];
    if (!poMeczu.has(m)) poMeczu.set(m, []);
    poMeczu.get(m)!.push(i);
  }
  const wybrane: number[] = [];
  for (const lista of poMeczu.values()) wybrane.push(...lista.sort((a, b) => porownaj(we, a, b)).slice(0, o.naMecz));
  return wybrane.sort((a, b) => porownaj(we, a, b)).slice(0, o.kandydatow);
}

const roznica = (a: Set<number>, b: Set<number>) => {
  let n = 0;
  for (const x of a) if (!b.has(x)) n++;
  return n;
};
/**
 * Alternatywa musi różnić się od innego kuponu co najmniej 2 zdarzeniami (zamiana jednego to za mało).
 * Kupony jednozdarzeniowe wystarczy, że są różne.
 */
export const rozneOdSiebie = (a: number[], b: number[]) => {
  const A = new Set(a);
  const B = new Set(b);
  return Math.max(roznica(A, B), roznica(B, A)) >= Math.min(2, Math.max(A.size, B.size));
};

function zbudujKupon(we: WejscieK, probki: Probki, idx: number[]): Kupon {
  const poMeczu = new Map<number, number[]>();
  for (const i of [...idx].sort((a, b) => a - b)) {
    const m = we.zdarzenia[i]![0];
    if (!poMeczu.has(m)) poMeczu.set(m, []);
    poMeczu.get(m)!.push(i);
  }
  const mecze: MeczKuponu[] = [...poMeczu.entries()]
    .map(([m, lista]) => {
      const g = grupaMeczu(we, probki, lista)!;
      const mk = we.mecze[m]!;
      return {
        id: mk.id,
        liga: mk.liga,
        start_utc: mk.start_utc,
        gospodarz: mk.gospodarz,
        gosc: mk.gosc,
        betbuilder: lista.length > 1,
        iloczyn: g.iloczyn,
        kurs: g.kurs,
        szansa: g.szansa,
        wspolczynnik: g.wsp,
        zdarzenia: lista.map((i) => {
          const w = we.zdarzenia[i]!;
          return { i, mecz: mk.id, rynek: w[1], wybor: w[2], linia: w[3], kurs: w[4], pewnosc: w[6], value: w[7], flagi: w[8], etykieta: w[9], combinable: w[5] === 1 };
        }),
      };
    })
    .sort((a, b) => a.start_utc.localeCompare(b.start_utc) || a.id.localeCompare(b.id));
  const kurs = mecze.reduce((a, m) => a * m.kurs, 1);
  const szansa = mecze.reduce((a, m) => a * m.szansa, 1);
  const s = [...idx].sort((a, b) => a - b);
  return { kurs, szansa, value: szansa * kurs - 1, zdarzen: idx.length, betbuilder: mecze.some((m) => m.betbuilder), mecze, klucz: s.join(",") };
}

/**
 * Najlepszy kupon (najwyższa szansa przy kursie w przedziale; remis → wyższe value) i alternatywy
 * różniące się od niego i od siebie co najmniej 2 zdarzeniami.
 */
export function zlozKupony(we: WejscieK, f: Filtr, teraz: Date, opcje: Opcje = {}, probki?: Probki): WynikK {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const o = { ...DOMYSLNE, ...opcje };
  const pr = probki ?? new Probki(we, o.losowania);
  const sym0 = pr.symulacji;
  const lo = Math.log(f.od);
  const hi = f.do == null ? Infinity : Math.log(f.do);
  const maks = Math.min(f.maksZdarzen ?? MAKS_ZDARZEN, MAKS_ZDARZEN);
  const bb = f.betbuilder !== false;

  const zdarzen = filtrujZdarzenia(we, f, teraz);
  const kand = kandydaci(we, zdarzen, o);
  const rodz = kand.map((i) => rodzina(we.rynki[String(we.zdarzenia[i]![1])]!));
  const meczeK = new Set(zdarzen.map((i) => we.zdarzenia[i]![0]));

  const pula = new Map<string, { idx: number[]; lnP: number; value: number }>();
  const dodajDoPuli = (nieposortowane: number[], lnK: number, lnP: number) => {
    const idx = nieposortowane.sort((a, b) => a - b);
    const k = idx.join(",");
    if (!pula.has(k)) pula.set(k, { idx, lnP, value: Math.exp(lnP + lnK) - 1 });
  };

  let beam: Stan[] = [{ idx: [], poz: -1, lnK: 0, lnP: 0, mecze: new Map(), rodziny: new Set() }];
  for (let krok = 0; krok < maks && beam.length; krok++) {
    const nowe: Potomek[] = [];
    for (const s of beam) {
      for (let p = s.poz + 1; p < kand.length; p++) {
        const i = kand[p]!;
        const w = we.zdarzenia[i]!;
        const lnKi = Math.log(w[4]);
        if (s.lnK + lnKi > hi + 1e-12) continue;
        const m = w[0];
        const wMeczu = s.mecze.get(m);
        let lnK: number;
        let lnP: number;
        let rodzinaKlucz = "";
        if (!wMeczu) {
          lnK = s.lnK + lnKi;
          lnP = s.lnP + Math.log(w[6]);
        } else {
          if (!bb || wMeczu.length >= o.maksNaMecz || !w[5] || !wMeczu.every((j) => we.zdarzenia[j]![5])) continue;
          rodzinaKlucz = `${m}|${rodz[p]}`;
          if (s.rodziny.has(rodzinaKlucz)) continue;
          const stara = grupaMeczu(we, pr, wMeczu)!;
          const nowa = grupaMeczu(we, pr, [...wMeczu, i]);
          if (!nowa) continue;
          lnK = s.lnK - Math.log(stara.kurs) + Math.log(nowa.kurs);
          if (lnK > hi + 1e-12) continue;
          lnP = s.lnP - Math.log(stara.szansa) + Math.log(nowa.szansa);
        }
        const kandydat: Potomek = { s, p, i, lnK, lnP, rodzina: rodzinaKlucz || `${m}|${rodz[p]}`, klucz: "" };
        if (lnK >= lo - 1e-12) dodajDoPuli([...s.idx, i], lnK, lnP);
        nowe.push(kandydat);
      }
    }
    // ocena częściowa: ln szansy na jednostkę ln kursu (mniej straty szansy na kurs = lepiej)
    const ocena = (x: Potomek) => (x.lnK > 0 ? x.lnP / x.lnK : -Infinity);
    const remis = (x: Potomek) => (x.klucz ||= [...x.s.idx, x.i].join(","));
    nowe.sort((a, b) => ocena(b) - ocena(a) || b.lnP - a.lnP || remis(a).localeCompare(remis(b)));
    beam = nowe.slice(0, o.szerokosc).map((x) => {
      const m = we.zdarzenia[x.i]![0];
      const mecze = new Map(x.s.mecze);
      mecze.set(m, [...(x.s.mecze.get(m) ?? []), x.i]);
      const rodziny = new Set(x.s.rodziny);
      rodziny.add(x.rodzina);
      return { idx: [...x.s.idx, x.i], poz: x.p, lnK: x.lnK, lnP: x.lnP, mecze, rodziny };
    });
    if (pula.size > 4000) break;
  }

  const posortowane = [...pula.values()].sort((a, b) => {
    const dp = Math.exp(b.lnP) - Math.exp(a.lnP);
    if (Math.abs(dp) >= 0.0005) return dp;
    return b.value - a.value || b.lnP - a.lnP || a.idx.join(",").localeCompare(b.idx.join(","));
  });
  const wybrane: number[][] = [];
  for (const k of posortowane) {
    if (wybrane.length > o.alternatyw) break;
    if (wybrane.every((x) => rozneOdSiebie(x, k.idx))) wybrane.push(k.idx);
  }
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    kupony: wybrane.map((idx) => zbudujKupon(we, pr, idx)),
    zdarzen: zdarzen.length,
    kandydatow: kand.length,
    meczow: meczeK.size,
    symulacji: pr.symulacji - sym0,
    czas_ms: Math.round(t1 - t0),
  };
}

// ------------------------------------------------------------------ przedziały i okna

export const PRZEDZIALY = [
  { id: "2.5-3.5", nazwa: "2,5–3,5", od: 2.5, do: 3.5 },
  { id: "3.5-5", nazwa: "3,5–5", od: 3.5, do: 5 },
  { id: "5-10", nazwa: "5–10", od: 5, do: 10 },
  { id: "100+", nazwa: "100+", od: 100, do: null },
] as const;

/** Koniec bieżącego dnia w Polsce (23:59:59) jako Date. */
export function koniecDniaPL(teraz: Date): Date {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const cz = Object.fromEntries(f.formatToParts(teraz).map((p) => [p.type, p.value]));
  const sekundyDoKonca = (23 - Number(cz.hour)) * 3600 + (59 - Number(cz.minute)) * 60 + (59 - Number(cz.second));
  return new Date(teraz.getTime() + sekundyDoKonca * 1000);
}
/** Data w Polsce (YYYY-MM-DD). */
export function dzienPL(teraz: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(teraz);
}

export function oknoCzasu(rodzaj: "dzis" | "24h" | "72h", teraz: Date): { od: string; do: string } {
  const do_ = rodzaj === "dzis" ? koniecDniaPL(teraz) : new Date(teraz.getTime() + (rodzaj === "24h" ? 24 : 72) * 3_600_000);
  return { od: teraz.toISOString(), do: do_.toISOString() };
}

// ------------------------------------------------------------------ zapis w bramce (POST /kupony)

const KATEGORIA: Record<string, string> = { celne: "strzaly", obrony: "inne" };
const KATEGORIE = ["wynik", "gole", "rozne", "kartki", "strzaly", "faule", "spalone", "inne"];
/** Grupa rynku z kontraktu → kategoria bramki (statystyki rynków). */
export function kategoria(grupa: string | undefined): string {
  const k = KATEGORIA[grupa ?? ""] ?? grupa ?? "inne";
  return KATEGORIE.includes(k) ? k : "inne";
}

/**
 * Zdarzenia kuponu w formacie bramki. `rynek` = etykieta (widzi ją Historia i admin), `typ` = `<marketId>:<wybór>`
 * (po nim skrypt rozliczający znajduje regułę w config/rynki.toml), `linia` jak w kontrakcie.
 */
export function zdarzeniaDoBramki(we: Pick<WejscieK, "rynki">, k: Kupon) {
  return k.mecze.flatMap((m) =>
    m.zdarzenia.map((z) => ({
      mecz_id: m.id,
      mecz: `${m.gospodarz} – ${m.gosc}`,
      liga: m.liga,
      start_utc: m.start_utc,
      rynek: z.etykieta || `${we.rynki[String(z.rynek)]?.nazwa ?? z.rynek}: ${z.wybor}`,
      typ: `${z.rynek}:${z.wybor}`,
      linia: z.linia,
      kategoria: kategoria(we.rynki[String(z.rynek)]?.grupa),
      kurs: z.kurs,
      pewnosc: Math.round(z.pewnosc * 10000) / 10000,
      betbuilder: m.betbuilder,
      ...(m.betbuilder ? { kurs_orientacyjny: true } : {}),
    })),
  );
}

// ------------------------------------------------------------------ korekta szansy kuponu (kupony/korekta.json)

export interface Korekta {
  wersja: number;
  data: string;
  przedzialy: { od: number; do: number | null; wspolczynnik: number }[];
}

/**
 * Współczynnik korekty dla kursu łącznego: przedział, w który wpada kurs; między przedziałami interpolacja
 * w skali logarytmu kursu (np. 10–100), poniżej pierwszego i powyżej ostatniego: skrajny współczynnik.
 */
export function wspolczynnikKorekty(kurs: number, korekta: Korekta | null | undefined): number {
  const p = [...(korekta?.przedzialy ?? [])].sort((a, b) => a.od - b.od);
  if (!p.length) return 1;
  for (const x of p) if (kurs >= x.od - 1e-9 && (x.do == null || kurs <= x.do + 1e-9)) return x.wspolczynnik;
  if (kurs < p[0]!.od) return p[0]!.wspolczynnik;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!;
    const b = p[i + 1]!;
    if (a.do != null && kurs > a.do && kurs < b.od) {
      const t = (Math.log(kurs) - Math.log(a.do)) / (Math.log(b.od) - Math.log(a.do));
      return a.wspolczynnik + t * (b.wspolczynnik - a.wspolczynnik);
    }
  }
  return p[p.length - 1]!.wspolczynnik;
}

/** Kupon z szansą po korekcie (szansa, value) i surową obok (szansaSurowa). Ranking kuponów się nie zmienia. */
export function zKorekta<T extends Kupon>(k: T, korekta: Korekta | null | undefined): T & { szansaSurowa: number; wspolczynnikKorekty: number } {
  const c = wspolczynnikKorekty(k.kurs, korekta);
  const szansa = k.szansa * c;
  return { ...k, szansa, value: szansa * k.kurs - 1, szansaSurowa: k.szansa, wspolczynnikKorekty: c };
}
