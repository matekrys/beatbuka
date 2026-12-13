// Składanie kuponów (Etap 5). Bez zależności poza symulatorem Etapu 3: działa w przeglądarce (Web Worker)
// i w Node (`node --experimental-strip-types kupony/cli.ts`), więc kupony apki i strona liczą to samo.
//
// Cel: najwyższa łączna szansa przy kursie łącznym w przedziale. Value (bez podatku) rozstrzyga remisy.
// Zdarzenia z różnych meczów: iloczyn pewności. Kilka zdarzeń z jednego meczu (betbuilder): pewności
// poprawione o zależność zmierzoną na wspólnej próbce symulatora (wzór z docs/kontrakty/typy.md).
import { rozlicz, symuluj, type Rozklad, type Wspolne, type Zdarzenie } from "../symulator/symulator.ts";
import BEZ_RYNKU from "./bez-rynku.json" with { type: "json" };

/**
 * Statystyki, których zdarzenia bez kontroli rynkiem (flaga brak_rynku) mogą wejść do kuponów (kupony/bez-rynku.json).
 * Od 2026-12-09 lista jest pusta: kalibracja na żywo 2–8.12 pokazała, że bez rynku zapowiedź jest zawyżona
 * (80–90% weszło w 71%), więc takie zdarzenia wypadają z kuponów obu modeli, także z BetBuildera. Typy i Mecz je pokazują.
 */
export const STATYSTYKI_BEZ_RYNKU: readonly string[] = BEZ_RYNKU.statystyki;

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
  /**
   * Lista BetBuildera meczu: true = znana (wtedy `combinable` zdarzenia mówi prawdę), false = mecz bez BetBuildera,
   * null albo brak = nie wiadomo. Grupa zdarzeń z meczu powstaje tylko przy true (mozeLaczyc).
   */
  betbuilder?: boolean | null;
}
/**
 * Zdarzenie w pliku kupony.json: [mecz (indeks), rynek, wybór, linia, kurs, combinable, pewność, value, flagi, etykieta,
 * pewność Modelu pokryć, value Modelu pokryć, kurs z pokryć, okna pokryć (int[12]), dopuszczenie (maska DOP_*),
 * część gospodarza w oknach (int[10], oknaGospodarza; null bez danych)].
 * Pola 10–14 doszły w wersji testowej Modelu pokryć; bez nich wiersz jest zdarzeniem modelu statystycznego.
 * Pole 15 (2026-12-04) służy tylko podpowiedzi „rozbicie na drużyny” na stronie, algorytm go nie czyta.
 * Wiersz tylko z Modelu pokryć ma pewność i value statystyczne 0 i −1 (nie przechodzi, bo nie ma DOP_STAT).
 */
export type WierszK = [
  number, number, string, number | null, number, 0 | 1, number, number, string[], string,
  (number | null)?, (number | null)?, (number | null)?, (number[] | null)?, number?, (number[] | null)?,
];

/** Dopuszczenie wiersza: model statystyczny (reguły z 2026-12-02). */
export const DOP_STAT = 1;
/** Dopuszczenie wiersza: Model pokryć (pewność pokryć ≥ PROG_DANYCH_POKRYC i historia obu drużyn). */
export const DOP_POKRYCIA = 2;
/** Zdarzenie bez kontroli rynkiem, które może wejść do BetBuilder: wszystkie dostępne okna pokryć ≥ 70%. */
export const DOP_SB_BEZ_RYNKU = 4;
/** Okna pokryć (kontrakt, pole okna_pokryc): kolejność par w pokrycia_okna. */
export const OKNA_POKRYC = ["f5", "f10", "dw5", "dw10", "h2h", "gorna"] as const;
/** H2H liczy się do średniej i do progu BetBuilder dopiero od tylu meczów (jak srednia_pokryc w kontrakcie). */
export const MIN_H2H = 3;
/** Próg okna pokryć dla zdarzenia bez kontroli rynkiem w BetBuilder (decyzja autora, 2026-12-03). */
export const PROG_OKNA_SB = 0.7;
/** Do kupony.json trafiają zdarzenia Modelu pokryć od tej pewności (rozmiar pliku; filtr strony w tym modelu zaczyna od 60%). */
export const PROG_DANYCH_POKRYC = 0.6;
/**
 * Domyślny minimalny kurs zdarzenia w kuponie (strona i kupony apki): 1,15 od 2026-12-11 (decyzja autora; wcześniej 1,20
 * od 2026-12-04, a jeszcze wcześniej 1,10). Przy 1,20 pewne gole (Superbet płaci 1,10–1,19) wypadały i kupony były z samych rożnych.
 */
export const MIN_KURS_ZDARZENIA = 1.15;
/** Cele kursu łącznego na ekranie Kupony i w kuponach apki (decyzja autora 2026-12-11, zamiast przedziałów od–do). */
export const CELE = [
  { id: "2.5", nazwa: "~2,5", cel: 2.5 },
  { id: "3.5", nazwa: "~3,5", cel: 3.5 },
  { id: "5", nazwa: "~5", cel: 5 },
] as const;
/**
 * Tolerancja celu: najpierw kurs łączny od celu do celu +15% (np. ~2,5 → 2,50–2,875), a gdy tam nie ma kuponu, ±15%.
 * W oknie wygrywa najwyższa szansa, a ta przy stałych zdarzeniach maleje z kursem, więc kupon ląduje tuż nad celem.
 */
export const TOLERANCJA_CELU = 0.15;
/** Okna kursu łącznego dla celu: [cel, cel × 1,15], potem [cel × 0,85, cel × 1,15]. */
export function oknaCelu(cel: number): { od: number; do: number; szerzej: boolean }[] {
  const r = (x: number) => Math.round(x * 10000) / 10000;
  return [
    { od: cel, do: r(cel * (1 + TOLERANCJA_CELU)), szerzej: false },
    { od: r(cel * (1 - TOLERANCJA_CELU)), do: r(cel * (1 + TOLERANCJA_CELU)), szerzej: true },
  ];
}
/** Pewność „Automatyczna”: najwyższy próg, przy którym da się złożyć kupon w tolerancji kursu (od 90% w dół do 70%). */
export const PROGI_AUTO = [0.9, 0.85, 0.8, 0.75, 0.7] as const;

export type Model = "stat" | "pokrycia";
/**
 * Pewność Modelu pokryć w kuponach jest obcięta do 99%: 10/10 w oknach nie znaczy 100% (backtest 2025/26: 90–100%
 * wchodzi w 81%), a pewność 100% psuje przeszukiwanie (każde takie zdarzenie „nic nie kosztuje”).
 */
export const MAKS_PEWNOSC_POKRYC = 0.99;

/** Czy wszystkie dostępne okna pokryć (int[12]) mają co najmniej `prog` trafień; H2H od MIN_H2H meczów. */
export function oknaPowyzej(okna: unknown, prog: number = PROG_OKNA_SB): boolean {
  if (!Array.isArray(okna) || okna.length < 12) return false;
  let dostepne = 0;
  for (let j = 0; j < 6; j++) {
    const traf = okna[2 * j];
    const n = okna[2 * j + 1];
    if (!(n > 0) || (OKNA_POKRYC[j] === "h2h" && n < MIN_H2H)) continue;
    dostepne++;
    if (traf / n < prog - 1e-9) return false;
  }
  return dostepne > 0;
}

/**
 * Czy zdarzenie może wejść do grupy BetBuilder (≥ 2 zdarzenia z jednego meczu): mecz ma znaną listę i zdarzenie na niej
 * jest (decyzja autora 2026-12-12, odwołuje „tag nie jest warunkiem” z 2026-12-03). Pojedynczo może grać każde.
 */
export const mozeLaczyc = (we: Pick<WejscieK, "mecze" | "zdarzenia">, i: number): boolean => {
  const w = we.zdarzenia[i]!;
  return w[5] === 1 && we.mecze[w[0]]?.betbuilder === true;
};

/** Maska dopuszczenia wiersza (pole 14); stare pliki bez niej: tylko model statystyczny. */
export const dopuszczenie = (w: WierszK): number => w[14] ?? DOP_STAT;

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
/** Progi pewności zdarzenia na ekranie Kupony (oba modele, decyzja autora 2026-12-09; bez „dowolna”). */
export const PROGI_PEWNOSCI = [0.7, 0.75, 0.8, 0.85, 0.9] as const;
/**
 * Liczby zdarzeń w jednej grupie BetBuilder: MAKS_BB = domyślna, gdy filtr nie podaje `maksBB` (kupony apki, zlecenia,
 * stare zadania; decyzja autora 2026-12-09), OPCJE_BB = ograniczenia do wyboru na stronie. BB_DOWOLNIE (0) = bez limitu
 * (decyzja autora 2026-12-11, domyślne na stronie): z jednego meczu tyle zdarzeń, ile przepuszczą wykluczenia (jedna
 * linia rodziny rynku, sprzeczności w symulacji) i limit zdarzeń kuponu.
 */
export const MAKS_BB = 2;
export const OPCJE_BB = [2, 3, 4] as const;
export const BB_DOWOLNIE = 0;

/** Czy pokrycia (kontrakt Etapu 3, int[14]) mają historię obu drużyn: n z ostatnich 10 ≥ MIN_HISTORII. */
export function maHistorie(pokrycia: unknown): boolean {
  return Array.isArray(pokrycia) && pokrycia.length >= 14 && pokrycia[3] >= MIN_HISTORII && pokrycia[9] >= MIN_HISTORII;
}

/**
 * Część gospodarza w oknach f5, f10, dw5, dw10, górna jako [traf, mecze] × 5 (bez H2H, które jest wspólne).
 * f5, f10 i dw5 pochodzą z `pokrycia` (int[14]), dw10 i górna z `pokrycia_gosp` (int[4], kontrakt od 2026-12-04).
 * Część gościa = okno z `pokrycia_okna` − część gospodarza. null bez `pokrycia`; bez `pokrycia_gosp` dw10 i górna = −1.
 */
export function oknaGospodarza(pokrycia: unknown, gosp: unknown): number[] | null {
  if (!Array.isArray(pokrycia) || pokrycia.length < 14) return null;
  // bez pokrycia_gosp (dane ze starszego modelu) dw10 i górna nie mają rozbicia: −1 = brak
  return [...pokrycia.slice(0, 6), ...(Array.isArray(gosp) && gosp.length >= 4 ? gosp.slice(0, 4) : [-1, -1, -1, -1])] as number[];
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
  const [iPp, iVp, iKp, iOk, iPg] = ["pewnosc_pokrycia", "value_pokrycia", "kurs_z_pokryc", "pokrycia_okna", "pokrycia_gosp"].map(i);
  const maPokrycia = iPp >= 0 && iOk >= 0;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const rynki: Record<string, RynekK> = {};
  const mecze: MeczK[] = [];
  const zdarzenia: WierszK[] = [];
  for (const m of t.mecze ?? []) {
    let dodane = 0;
    for (const x of m.typy ?? []) {
      const p = x[iP];
      const r = t.rynki?.[String(x[iR])];
      if (!r || !(x[iK] > 1.01) || (x[iZ] ?? 0) > 1e-6) continue;
      if (wymagajHistorii && !maHistorie(x[iPk])) continue;
      const flagi: string[] = Array.isArray(x[iF]) ? x[iF] : [];
      // model statystyczny: pewność, bez flag wykluczających, value od −5%
      const value = p == null ? null : (x[iV] ?? p * x[iK] - 1);
      const okStat = p != null && !flagi.some((f) => FLAGI_WYKLUCZONE.includes(f)) && value! >= minValue - 1e-9;
      // Model pokryć: bez kontroli rynkiem i bez flag modelu; reguły to pewność (filtr) i historia obu drużyn
      const pp = maPokrycia ? x[iPp] : null;
      const okPokr = pp != null && pp >= PROG_DANYCH_POKRYC - 1e-9;
      if (!okStat && !okPokr) continue;
      let dop = (okStat ? DOP_STAT : 0) | (okPokr ? DOP_POKRYCIA : 0);
      if (okStat && flagi.includes("brak_rynku") && oknaPowyzej(x[iOk])) dop |= DOP_SB_BEZ_RYNKU;
      rynki[String(x[iR])] ??= { stat: r.stat, zakres: r.zakres, podmiot: r.podmiot, typ: r.typ, grupa: r.grupa, nazwa: r.nazwa };
      const wiersz: WierszK = [mecze.length, x[iR], x[iW], x[iL] ?? null, x[iK], x[iC] ? 1 : 0, okStat ? p : 0, okStat ? r3(value!) : -1, flagi, x[iE] ?? ""];
      if (maPokrycia) {
        wiersz.push(pp ?? null, pp == null ? null : r3(x[iVp] ?? pp * x[iK] - 1), x[iKp] ?? null, Array.isArray(x[iOk]) ? x[iOk] : null, dop);
        const gosp = oknaGospodarza(x[iPk], iPg >= 0 ? x[iPg] : null);
        if (gosp) wiersz.push(gosp);
      }
      zdarzenia.push(wiersz);
      dodane++;
    }
    if (dodane) {
      mecze.push({ id: String(m.id), liga: m.liga, start_utc: m.start_utc, gospodarz: m.gospodarz, gosc: m.gosc, symulator: m.symulator ?? null, betbuilder: m.betbuilder ?? null });
    }
  }
  return { format: 1, wygenerowano: t.wygenerowano ?? null, rynki, symulator: t.symulator ?? null, mecze, zdarzenia };
}

// ------------------------------------------------------------------ filtr i wynik

export interface Filtr {
  /**
   * Docelowy kurs łączny (np. 2,5). Gdy jest, `od` i `do` są pomijane: algorytm szuka w oknach oknaCelu(cel)
   * (najpierw cel…cel +15%, potem ±15%).
   */
  cel?: number | null;
  /** Pewność „Automatyczna”: najwyższy próg z PROGI_AUTO, przy którym jest kupon w tolerancji kursu; minPewnosc pomijane. */
  pewnoscAuto?: boolean;
  /**
   * Odwołane 2026-12-11 wieczorem (decyzja autora: „wybieramy najlepsze pewności, jak będą różne, to będą same różne”):
   * limit zdarzeń z jednej statystyki na kuponie. Pole nic nie zmienia; zostaje dla zgodności zapisanych zadań i backtestu.
   */
  maksNaStatystyke?: number | null;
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
  /**
   * Dawniej: kupony bez zdarzeń z flagą brak_rynku. Od 2026-12-09 te zdarzenia wypadają zawsze (oba modele, BetBuilder też),
   * chyba że ich statystyka jest w STATYSTYKI_BEZ_RYNKU; pole zostaje dla zgodności zadań apki.
   */
  bezBrakuRynku?: boolean;
  /** Czy wolno łączyć kilka zdarzeń z jednego meczu (betbuilder). Kupony apki: nie. */
  betbuilder?: boolean;
  /** Model pewności: statystyczny (domyślnie) albo Model pokryć (pola 10–11 wiersza). */
  model?: Model;
  /** Minimalny kurs pojedynczego zdarzenia (np. 1,10); brak = bez progu. */
  minKurs?: number | null;
  /**
   * Odwołane 2026-12-09 (decyzja autora): dawny wyjątek dopuszczał zdarzenia bez kontroli rynkiem w grupie BetBuilder,
   * gdy wszystkie okna pokryć miały ≥ 70%. Pole nic już nie zmienia; zostaje dla zgodności zapisanych zadań.
   */
  sbBezRynku?: boolean;
  /** Statystyki dopuszczone bez kontroli rynkiem; brak = STATYSTYKI_BEZ_RYNKU (kupony/bez-rynku.json). Do testów. */
  bezRynku?: readonly string[] | null;
  /**
   * Rodzaj kuponu na stronie: „tylko” = wyłącznie grupy ≥ 2 zdarzeń z jednego meczu (BetBuilder; jeden lub kilka meczów),
   * „bez” = jedno zdarzenie na mecz (jak betbuilder: false), „dowolny” (domyślnie) = jedno i drugie.
   */
  rodzaj?: RodzajKuponu;
  /** Najwięcej zdarzeń w jednej grupie BetBuilder (2–4); BB_DOWOLNIE (0) = bez limitu; brak = MAKS_BB (2). */
  maksBB?: number | null;
}
export type RodzajKuponu = "dowolny" | "tylko" | "bez";

/**
 * Wejście widziane przez wybrany model: przy Modelu pokryć pewność i value z pól 10–11. Indeksy zdarzeń
 * i rynki zostają, więc próbki symulatora (Probki) są wspólne dla obu modeli.
 */
export function wejscieModelu(we: WejscieK, model: Model = "stat"): WejscieK {
  if (model === "stat") return we;
  return {
    ...we,
    zdarzenia: we.zdarzenia.map((w) => {
      if (w[10] == null) return w;
      const p = Math.min(w[10], MAKS_PEWNOSC_POKRYC);
      return [...w.slice(0, 6), p, p < w[10] ? Math.round((p * w[4] - 1) * 1000) / 1000 : (w[11] ?? -1), ...w.slice(8)] as WierszK;
    }),
  };
}

export interface Opcje {
  szerokosc?: number;
  losowania?: number;
  naMecz?: number;
  kandydatow?: number;
  maksNaMecz?: number;
  alternatyw?: number;
  /** Tylko kupony, w których każda grupa BetBuilder ma sprawdzony kurs (Probki.kursy). */
  tylkoSprawdzone?: boolean;
}
export const MAKS_ZDARZEN = 20;
// maksNaMecz: twardy limit zdarzeń z jednego meczu niezależnie od filtra (do 2026-12-11: 4, czyli tyle, ile największa
// opcja „do 4”); przy „Dowolnie” granicą jest limit zdarzeń kuponu
const DOMYSLNE: Required<Opcje> = { szerokosc: 200, losowania: 4096, naMecz: 30, kandydatow: 700, maksNaMecz: MAKS_ZDARZEN, alternatyw: 2, tylkoSprawdzone: false };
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
  /** Okna pokryć int[12] (f5, f10, dw5, dw10, h2h, górna), średnia pokryć i kurs z pokryć; null w starych plikach. */
  okna?: number[] | null;
  /** Część gospodarza w oknach (oknaGospodarza, int[10]); null bez danych. Tylko do podpowiedzi. */
  oknaGosp?: number[] | null;
  /** Statystyka i podmiot rynku (podpis rozbicia: strzelone / stracone). */
  stat?: string;
  podmiot?: string;
  sredniaPokryc?: number | null;
  kursZPokryc?: number | null;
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
  /** BetBuilder bez wspólnej próbki symulatora: szansa = iloczyn, bez korekty zależności. */
  bezKorekty?: boolean;
  /** BetBuilder ze sprawdzonym (prawdziwym) łącznym kursem; bez tego pola kurs jest orientacyjny. */
  sprawdzony?: boolean;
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
  /** Któryś BetBuilder ma kurs orientacyjny (niesprawdzony), więc kurs łączny też jest orientacyjny. */
  orientacyjny: boolean;
  mecze: MeczKuponu[];
  /** Klucz do porównań: posortowane indeksy zdarzeń. */
  klucz: string;
  /** Próg pewności zdarzeń, przy którym kupon powstał (pewność „Automatyczna” pokazuje go na karcie). */
  prog?: number | null;
  /** Kupon z okna ±15% (w oknie od celu do celu +15% nie było kuponu). */
  szerzej?: boolean;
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

  /** Sprawdzone kursy grup BetBuilder; podmieniane między rundami sprawdzania (kupony/sprawdzanie.ts). */
  kursy: KursyGrup = new Map();
  sprawdzonaGrupa(idx: number[]): KursGrupy | undefined {
    if (!this.kursy.size) return undefined;
    const z = idx.map((i) => this.we.zdarzenia[i]!);
    return this.kursy.get(kluczGrupy(this.we.mecze[z[0]![0]]!.id, z.map((w) => kluczZdarzenia(w[1], w[2], w[3]))));
  }

  private wspolne = new Map<string, { razem: number; pKazde: number[]; pokrywaSie: boolean } | null>();
  /**
   * Wspólne trafienia zdarzeń z jednego meczu na próbce (zależą tylko od zdarzeń, nie od modelu pewności), z pamięcią:
   * te same pary i trójki wracają w każdym kroku przeszukiwania i w każdym przebiegu. null = któreś bez maski.
   */
  wspolneTrafienia(idx: number[]): { razem: number; pKazde: number[]; pokrywaSie: boolean } | null {
    const k = idx.join(",");
    let x = this.wspolne.get(k);
    if (x !== undefined) return x;
    const maski = idx.map((i) => this.maska(i));
    if (maski.some((m) => !m)) x = null;
    else {
      const n = this.losowania;
      const pKazde = maski.map((m) => licz([m!]) / n);
      let pokrywaSie = false;
      // para pokrywająca się: jedno prawie zawsze wynika z drugiego (powyżej 1,5 i powyżej 0,5 drużyny itp.)
      for (let a = 0; a < maski.length && !pokrywaSie; a++) {
        for (let b = a + 1; b < maski.length; b++) {
          if (licz([maski[a]!, maski[b]!]) / n >= 0.99 * Math.min(pKazde[a]!, pKazde[b]!)) { pokrywaSie = true; break; }
        }
      }
      x = { razem: licz(maski as Uint32Array[]), pKazde, pokrywaSie };
    }
    this.wspolne.set(k, x);
    return x;
  }
}

/** Sprawdzona grupa BetBuilder: prawdziwy łączny kurs albo zestaw, którego nie da się połączyć. */
export type KursGrupy = { kurs: number } | { zablokowana: true };
/** Sprawdzone grupy: kluczGrupy → wynik. Grupy spoza mapy mają kurs orientacyjny. */
export type KursyGrup = ReadonlyMap<string, KursGrupy>;
/** Zdarzenie w obrębie meczu: `rynek|wybór|linia` (linia pusta, gdy jej nie ma), np. „704|pow|8.5”. */
export const kluczZdarzenia = (rynek: number, wybor: string, linia: number | null): string => `${rynek}|${wybor}|${linia ?? ""}`;
/** Klucz grupy: mecz i zdarzenia bez względu na kolejność. */
export const kluczGrupy = (mecz: string, zdarzenia: readonly string[]): string => `${mecz}#${[...zdarzenia].sort().join("&")}`;

interface WynikGrupy {
  szansa: number;
  kurs: number;
  iloczyn: number;
  wsp: number;
  bezKorekty?: boolean;
  /** Kurs grupy jest sprawdzony (prawdziwy), a nie orientacyjny. */
  sprawdzony?: boolean;
}

/**
 * Łączna szansa i kurs zdarzeń z jednego meczu. null = połączenie niedozwolone (nasze wykluczenia albo sprawdzenie
 * mówi, że zestawu nie da się złożyć). Sprawdzony kurs (Probki.kursy) zastępuje orientacyjny; szansa się nie zmienia.
 */
export function grupaMeczu(we: WejscieK, probki: Probki, idx: number[]): WynikGrupy | null {
  const g = grupaOrientacyjna(we, probki, idx);
  if (!g || idx.length < 2) return g;
  const s = probki.sprawdzonaGrupa(idx);
  if (!s) return g;
  return "zablokowana" in s ? null : { ...g, kurs: s.kurs, sprawdzony: true };
}

function grupaOrientacyjna(we: WejscieK, probki: Probki, idx: number[]): WynikGrupy | null {
  const w = idx.map((i) => we.zdarzenia[i]!);
  const iloczyn = w.reduce((a, x) => a * x[4], 1);
  const pIl = w.reduce((a, x) => a * x[6], 1);
  if (idx.length === 1) return { szansa: pIl, kurs: iloczyn, iloczyn, wsp: 1 };
  const wsp0 = probki.wspolneTrafienia(idx);
  if (!wsp0) {
    // Brak wspólnej próbki symulatora (np. mecz bez modelu statystyk): nie da się sprawdzić sprzeczności ani zmierzyć
    // zależności. Dopuszczamy tylko zdarzenia z różnych statystyk (gole, rożne, kartki…), bo w jednej statystyce
    // sprzeczność jest możliwa (gole w meczu i w połowie); szansa = iloczyn, bez korekty zależności.
    const staty = w.map((x) => we.rynki[String(x[1])]?.stat);
    if (staty.some((st) => !st) || new Set(staty).size < staty.length) return null;
    return { szansa: pIl, kurs: iloczyn, iloczyn, wsp: 1, bezKorekty: true };
  }
  const n = probki.n;
  const { pKazde, razem } = wsp0;
  if (razem < 10) return null; // wykluczają się (albo prawie)
  if (wsp0.pokrywaSie) return null;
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
  samotne: number; // mecze, w których jest tylko jedno zdarzenie dopuszczone wyłącznie w BetBuilder
}

interface Potomek {
  s: Stan;
  p: number;
  i: number;
  lnK: number;
  lnP: number;
  rodzina: string;
  klucz: string;
  samotne: number;
}

/** Statystyka zdarzenia: grupa rynku z kontraktu (gole, rozne, kartki, wynik…), bez niej statystyka (raporty, testy). */
export const statystykaRynku = (r: RynekK | undefined): string => r?.grupa || r?.stat || "?";

export function filtrujZdarzenia(we: WejscieK, f: Filtr, teraz: Date): number[] {
  const od = Math.max(Date.parse(f.okno.od), teraz.getTime());
  const do_ = Date.parse(f.okno.do);
  const okMecz = we.mecze.map((m) => {
    const t = Date.parse(m.start_utc);
    return t > od && t <= do_ && (!f.ligi?.length || f.ligi.includes(m.liga));
  });
  const pokr = f.model === "pokrycia";
  // Model pokryć: bez progu value (reguły autora: pewność i historia), chyba że „Tylko z value”
  const minV = f.tylkoValue ? 1e-9 : pokr ? -Infinity : (f.minValue ?? MIN_VALUE);
  const minP = Math.max(f.minPewnosc ?? 0, pokr ? PROG_DANYCH_POKRYC : 0);
  const minK = f.minKurs ?? 0;
  const out: number[] = [];
  we.zdarzenia.forEach((w, i) => {
    if (!okMecz[w[0]] || w[6] < minP - 1e-9 || w[7] < minV || w[4] < minK - 1e-9) return;
    const dop = dopuszczenie(w);
    const r = we.rynki[String(w[1])];
    if (!r) return;
    // bez kontroli rynkiem: poza kuponami w obu modelach, chyba że statystyka wróciła na listę (decyzja 2026-12-09)
    if (w[8].includes("brak_rynku") && !(f.bezRynku ?? STATYSTYKI_BEZ_RYNKU).includes(r.stat)) return;
    if (pokr) {
      if (!(dop & DOP_POKRYCIA)) return;
      // „podejrzane” (nietypowo wysoka pewność lub value bez kontroli rynkiem) wykluczone w obu modelach
      if (w[8].includes("podejrzane")) return;
    } else {
      if (!(dop & DOP_STAT)) return;
      if (w[8].some((x) => FLAGI_WYKLUCZONE.includes(x))) return;
    }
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
  return sprawnosc(wa) - sprawnosc(wb) || wb[6] - wa[6] || wb[4] - wa[4] || a - b;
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
 * Od 2026-12-04 i tak nie może mieć z nim żadnego wspólnego meczu (bezWspolnychMeczow, w zlozRaz).
 * Kupony jednozdarzeniowe wystarczy, że są różne.
 */
export const rozneOdSiebie = (a: number[], b: number[]) => {
  const A = new Set(a);
  const B = new Set(b);
  return Math.max(roznica(A, B), roznica(B, A)) >= Math.min(2, Math.max(A.size, B.size));
};

const meczeKuponu = (we: WejscieK, idx: number[]) => new Set(idx.map((i) => we.zdarzenia[i]![0]));
/** Czy kupon `a` ma mecz, którego nie ma kupon `b` (dawny warunek alternatyw z 2026-12-03). */
export const maInnyMecz = (a: Set<number>, b: Set<number>) => [...a].some((m) => !b.has(m));
/**
 * Warunek alternatyw (decyzja autora 2026-12-04, ostrzejsza niż maInnyMecz): najlepszy kupon i alternatywy nie mają
 * żadnego wspólnego meczu, każdy kupon gra inne mecze.
 */
export const bezWspolnychMeczow = <T>(a: Set<T>, b: Set<T>) => [...a].every((m) => !b.has(m));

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
        ...(g.bezKorekty ? { bezKorekty: true } : {}),
        ...(g.sprawdzony ? { sprawdzony: true } : {}),
        zdarzenia: lista.map((i) => {
          const w = we.zdarzenia[i]!;
          return {
            i, mecz: mk.id, rynek: w[1], wybor: w[2], linia: w[3], kurs: w[4], pewnosc: w[6], value: w[7], flagi: w[8], etykieta: w[9], combinable: w[5] === 1,
            okna: w[13] ?? null, oknaGosp: w[15] ?? null, stat: we.rynki[String(w[1])]?.stat, podmiot: we.rynki[String(w[1])]?.podmiot, sredniaPokryc: w[10] ?? null, kursZPokryc: w[12] ?? null,
          };
        }),
      };
    })
    .sort((a, b) => a.start_utc.localeCompare(b.start_utc) || a.id.localeCompare(b.id));
  const kurs = mecze.reduce((a, m) => a * m.kurs, 1);
  const szansa = mecze.reduce((a, m) => a * m.szansa, 1);
  const s = [...idx].sort((a, b) => a - b);
  return { kurs, szansa, value: szansa * kurs - 1, zdarzen: idx.length, betbuilder: mecze.some((m) => m.betbuilder), orientacyjny: mecze.some((m) => m.betbuilder && !m.sprawdzony), mecze, klucz: s.join(",") };
}

/**
 * Najlepszy kupon (najwyższa szansa przy kursie w przedziale; remis → wyższe value) i alternatywy
 * bez żadnego wspólnego meczu z nim i ze sobą nawzajem (od 2026-12-04).
 *
 * Cel kursu (`cel`, od 2026-12-11): przedział to najpierw [cel, cel +15%], a bez kuponu tam [cel −15%, cel +15%].
 * Pewność „Automatyczna” (`pewnoscAuto`): progi 90 → 70%, w każdym oknie pierwszy próg z kuponem daje najlepszy kupon;
 * brakujące alternatywy dochodzą z niższych progów tego samego okna (bez meczów już wybranych kuponów). Każdy kupon
 * ma swój próg w polu `prog`.
 */
export function zlozKupony(weWejscie: WejscieK, f: Filtr, teraz: Date, opcje: Opcje = {}, probki?: Probki, weModelu?: WejscieK): WynikK {
  const we = weModelu ?? wejscieModelu(weWejscie, f.model);
  const pr = probki ?? new Probki(weWejscie, opcje.losowania ?? DOMYSLNE.losowania);
  const okna = f.cel != null && f.cel > 1 ? oknaCelu(f.cel) : [{ od: f.od, do: f.do, szerzej: false }];
  const progi: (number | null)[] = f.pewnoscAuto ? [...PROGI_AUTO] : [f.minPewnosc ?? null];
  const alternatyw = opcje.alternatyw ?? DOMYSLNE.alternatyw;
  let czas = 0;
  const sym0 = pr.symulacji;
  let ostatni: WynikRaz | null = null;
  for (const okno of okna) {
    const wybrane: { idx: number[]; prog: number | null }[] = [];
    let staty: WynikRaz | null = null;
    for (const prog of progi) {
      if (wybrane.length > alternatyw) break;
      const fp: Filtr = { ...f, od: okno.od, do: okno.do, minPewnosc: prog };
      const zajete = new Set(wybrane.flatMap((x) => [...meczeKuponu(we, x.idx)]));
      const w = wybrane.length
        ? zlozRaz(fp, teraz, { ...opcje, alternatyw: alternatyw - wybrane.length }, pr, we, zajete)
        : zlozPrzedzial(fp, teraz, opcje, pr, we);
      czas += w.czas_ms;
      staty ??= w;
      ostatni = w;
      if (!wybrane.length && w.idx.length) staty = w;
      for (const idx of w.idx) if (wybrane.length <= alternatyw) wybrane.push({ idx, prog });
    }
    if (wybrane.length) {
      return {
        kupony: wybrane.map((x) => ({ ...zbudujKupon(we, pr, x.idx), prog: x.prog, ...(okno.szerzej ? { szerzej: true } : {}) })),
        zdarzen: staty!.zdarzen,
        kandydatow: staty!.kandydatow,
        meczow: staty!.meczow,
        symulacji: pr.symulacji - sym0,
        czas_ms: czas,
      };
    }
  }
  return { ...bezIdx(ostatni!), kupony: [], symulacji: pr.symulacji - sym0, czas_ms: czas };
}

/** Jeden przedział kursu i jeden próg pewności: przebiegi z wariantami, alternatywy, ponowienie z min. kursem. */
function zlozPrzedzial(f: Filtr, teraz: Date, opcje: Opcje, pr: Probki, we: WejscieK): WynikRaz {
  const wynik = zlozRaz(f, teraz, opcje, pr, we);
  if (wynik.idx.length || !(f.od > 1)) return wynik;
  // Wysoki przedział przy samych pewnych zdarzeniach z niskim kursem (np. Model pokryć, 100+): przeszukiwanie
  // zachłannie zbiera kursy 1,10 i nie dochodzi do progu w MAKS_ZDARZEN krokach. Wtedy, i tylko wtedy, ponawiamy
  // z minimalnym kursem zdarzenia bliskim średniej potrzebnej do progu (kurs od ^ (1 / maks. liczba zdarzeń)).
  const maks = Math.min(f.maksZdarzen ?? MAKS_ZDARZEN, MAKS_ZDARZEN);
  const srednia = Math.exp(Math.log(f.od) / maks);
  let czas = wynik.czas_ms;
  for (const mnoznik of [0.92, 0.96, 1]) {
    const prog = Math.round(srednia * mnoznik * 100) / 100;
    if (prog <= (f.minKurs ?? 0) + 1e-9) continue;
    const w = zlozRaz({ ...f, minKurs: prog }, teraz, opcje, pr, we);
    czas += w.czas_ms;
    if (w.idx.length) return { ...w, czas_ms: czas };
  }
  return { ...wynik, czas_ms: czas };
}

/** Wynik jednego przeszukania z indeksami zdarzeń wybranych kuponów (do szukania kolejnej alternatywy). */
type WynikRaz = WynikK & { idx: number[][] };
const bezIdx = ({ idx: _, ...w }: WynikRaz): WynikK => w;

/** Liczba zdarzeń w grupie BetBuilder z filtra: 2–4, domyślnie MAKS_BB; „Dowolnie” (0) = limit zdarzeń kuponu. */
export const maksBB = (f: Filtr): number =>
  f.maksBB === BB_DOWOLNIE ? Math.max(Math.min(f.maksZdarzen ?? MAKS_ZDARZEN, MAKS_ZDARZEN), 2) : Math.min(Math.max(Math.round(f.maksBB ?? MAKS_BB), 2), 4);

/**
 * Wartości `maksBB` przebiegów z rozmiarami grup BetBuilder (monotoniczność): od limitu filtra w dół do 2.
 * Przy „Dowolnie” przebieg bez limitu (BB_DOWOLNIE) i przebiegi „do 4”, „do 3”, „do 2” (opcje ze strony), a nie każdy
 * rozmiar od 20 w dół: wynik nigdy nie jest gorszy niż przy którejkolwiek opcji z listy, a dochodzi jeden przebieg.
 */
export function rozmiaryBB(f: Filtr): number[] {
  const n = maksBB(f);
  if (f.maksBB === BB_DOWOLNIE) return [BB_DOWOLNIE, ...[...OPCJE_BB].reverse().filter((x) => x < n)];
  return Array.from({ length: n - 1 }, (_, j) => n - j);
}

/**
 * Przebiegi przeszukiwania dla filtra (monotoniczność, 2026-12-09). Beam search jest heurystyką: przy luźniejszym filtrze
 * (więcej zdarzeń, większe grupy BetBuilder) potrafił zgubić kupon, który znajdował przy ostrzejszym, więc najlepszy kupon
 * „od 70%” wychodził gorszy niż „od 80%”. Dlatego obok przebiegu z filtrem użytkownika liczymy przebiegi z każdym
 * ostrzejszym wariantem: wyższe progi pewności z PROGI_PEWNOSCI, mniejsze grupy BetBuilder, a przy „Dowolny” też „Bez”
 * i „Tylko BetBuilder”. Każdy kupon ostrzejszego wariantu spełnia filtr użytkownika, a wynik to najlepszy kupon ze
 * wszystkich przebiegów, więc luźniejszy filtr nigdy nie da gorszego najlepszego kuponu niż ostrzejszy.
 */
export function warianty(f: Filtr): Filtr[] {
  const minP = f.minPewnosc ?? 0;
  const progi = [minP, ...PROGI_PEWNOSCI.filter((p) => p > minP + 1e-9)];
  const bb = f.betbuilder !== false && f.rodzaj !== "bez";
  const rodzaje: RodzajKuponu[] = !bb ? [f.rodzaj ?? "dowolny"] : f.rodzaj === "tylko" ? ["tylko"] : ["dowolny", "bez", "tylko"];
  const out: Filtr[] = [];
  for (const p of progi) {
    for (const r of rodzaje) {
      const rozmiary = !bb || r === "bez" ? [f.maksBB === BB_DOWOLNIE ? BB_DOWOLNIE : maksBB(f)] : rozmiaryBB(f);
      for (const n of rozmiary) out.push({ ...f, minPewnosc: p || null, rodzaj: r, ...(r === "bez" ? { betbuilder: false } : {}), maksBB: n });
    }
  }
  return out;
}

/** Kupon w przedziale znaleziony w przeszukiwaniu: stan + ostatnie zdarzenie (indeksy składane dopiero przy wyborze). */
type Wpis = { s: Stan; i: number; lnP: number; value: number; idx?: number[] };
/** Najwięcej kuponów z jednego przebiegu, które czekają na wybór najlepszego i alternatyw (najwyższa szansa). */
const MAKS_PULI = 5000;

/** Kopiec „najgorszy na górze” o stałej pojemności: wybór najlepszych stanów bez sortowania wszystkich potomków. */
class Najlepsze<T> {
  readonly el: T[] = [];
  private pojemnosc: number;
  private lepszy: (a: T, b: T) => number;
  constructor(pojemnosc: number, lepszy: (a: T, b: T) => number) {
    this.pojemnosc = pojemnosc;
    this.lepszy = lepszy;
  }
  /** Czy x ma szansę wejść (pełny kopiec: x lepszy niż najgorszy). */
  wejdzie(x: T): boolean {
    return this.el.length < this.pojemnosc || this.lepszy(x, this.el[0]!) < 0;
  }
  dodaj(x: T) {
    const h = this.el;
    const gorszy = (a: number, b: number) => this.lepszy(h[a]!, h[b]!) > 0;
    if (h.length < this.pojemnosc) {
      h.push(x);
      for (let j = h.length - 1; j > 0; ) {
        const r = (j - 1) >> 1;
        if (!gorszy(j, r)) break;
        [h[j], h[r]] = [h[r]!, h[j]!];
        j = r;
      }
      return;
    }
    if (!(this.lepszy(x, h[0]!) < 0)) return;
    h[0] = x;
    for (let j = 0; ; ) {
      const a = 2 * j + 1;
      const b = a + 1;
      let n = j;
      if (a < h.length && gorszy(a, n)) n = a;
      if (b < h.length && gorszy(b, n)) n = b;
      if (n === j) break;
      [h[j], h[n]] = [h[n]!, h[j]!];
      j = n;
    }
  }
}
/** Jedno przeszukiwanie (beam search) dla jednego wariantu filtra: dopisuje kupony w przedziale do puli. */
function przeszukaj(f: Filtr, teraz: Date, o: Required<Opcje>, pr: Probki, we: WejscieK, pula: Wpis[], bezMeczow?: Set<number>) {
  const lo = Math.log(f.od);
  const hi = f.do == null ? Infinity : Math.log(f.do);
  const maks = Math.min(f.maksZdarzen ?? MAKS_ZDARZEN, MAKS_ZDARZEN);
  const tylkoGrupy = f.rodzaj === "tylko";
  const bb = f.betbuilder !== false && f.rodzaj !== "bez";

  // „Tylko BetBuilder”: każde zdarzenie otwiera grupę meczu, która musi się domknąć drugim zdarzeniem
  // (zdarzenie spoza listy BetBuildera nigdy jej nie domknie, więc przy „Tylko BetBuilder” od razu wypada)
  const zdarzen = filtrujZdarzenia(we, f, teraz).filter((i) => !bezMeczow?.has(we.zdarzenia[i]![0]) && (!tylkoGrupy || mozeLaczyc(we, i)));
  const kand = kandydaci(we, zdarzen, o);
  const rodz = kand.map((i) => rodzina(we.rynki[String(we.zdarzenia[i]![1])]!));
  const meczeK = new Set(zdarzen.map((i) => we.zdarzenia[i]![0]));
  // zdarzenia, które muszą być w grupie BetBuilder: przy „Tylko BetBuilder” wszystkie (dawny wyjątek bez rynku odwołany)
  const tylkoSb = new Set(tylkoGrupy ? zdarzen : []);
  const naMecz = Math.min(o.maksNaMecz, maksBB(f));
  const start = pula.length;
  // ocena częściowa: ln szansy na jednostkę ln kursu (mniej straty szansy na kurs = lepiej)
  const ocena = (x: Potomek) => (x.lnK > 0 ? x.lnP / x.lnK : -Infinity);
  const remis = (x: Potomek) => (x.klucz ||= [...x.s.idx, x.i].join(","));
  // remis oceny (np. pewność 100% w Modelu pokryć: ocena 0 przy każdym kursie) → wyższy kurs, bo nic nie kosztuje
  const lepszy = (a: Potomek, b: Potomek) => ocena(b) - ocena(a) || b.lnK - a.lnK || b.lnP - a.lnP || remis(a).localeCompare(remis(b));
  // stany z niedomkniętą grupą BetBuilder (nie mogą jeszcze być kuponem) zajmują najwyżej 1/4 szerokości
  // („Tylko BetBuilder”: co drugi krok każdy stan ma otwartą grupę, więc bez limitu)
  const limitSamotnych = tylkoGrupy ? o.szerokosc : Math.floor(o.szerokosc / 4);

  // ostatnia runda sprawdzania: do puli tylko kupony, których każda grupa ma sprawdzony kurs
  const sprawdzone = (s: Stan, m: number, i: number) => {
    const wMeczu = s.mecze.get(m);
    if (wMeczu && !pr.sprawdzonaGrupa([...wMeczu, i])) return false;
    for (const [mecz, idx] of s.mecze) if (mecz !== m && idx.length > 1 && !pr.sprawdzonaGrupa(idx)) return false;
    return true;
  };

  let beam: Stan[] = [{ idx: [], poz: -1, lnK: 0, lnP: 0, mecze: new Map(), rodziny: new Set(), samotne: 0 }];
  for (let krok = 0; krok < maks && beam.length; krok++) {
    // najlepsze stany osobno bez i z niedomkniętą grupą: z ich sumy wybór jest taki sam jak z sortowania wszystkich
    const pelne = new Najlepsze<Potomek>(o.szerokosc, lepszy);
    const otwarte = new Najlepsze<Potomek>(limitSamotnych, lepszy);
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
        let samotne = s.samotne;
        if (!wMeczu) {
          lnK = s.lnK + lnKi;
          lnP = s.lnP + Math.log(w[6]);
          // zdarzenie tylko do BetBuilder otwiera grupę meczu; naraz najwyżej jedna niedomknięta grupa
          if (tylkoSb.has(i) && ++samotne > 1) continue;
        } else {
          if (!bb || wMeczu.length >= naMecz) continue;
          // oba końce pary muszą być na liście BetBuildera meczu (kolejne zdarzenia sprawdziły się przy dokładaniu)
          if (!mozeLaczyc(we, i) || !mozeLaczyc(we, wMeczu[0]!)) continue;
          rodzinaKlucz = `${m}|${rodz[p]}`;
          if (s.rodziny.has(rodzinaKlucz)) continue;
          const stara = grupaMeczu(we, pr, wMeczu)!;
          const nowa = grupaMeczu(we, pr, [...wMeczu, i]);
          if (!nowa) continue;
          lnK = s.lnK - Math.log(stara.kurs) + Math.log(nowa.kurs);
          if (lnK > hi + 1e-12) continue;
          lnP = s.lnP - Math.log(stara.szansa) + Math.log(nowa.szansa);
          if (wMeczu.length === 1 && tylkoSb.has(wMeczu[0]!)) samotne--;
        }
        if (lnK >= lo - 1e-12 && samotne === 0 && (!o.tylkoSprawdzone || sprawdzone(s, m, i))) pula.push({ s, i, lnP, value: Math.exp(lnP + lnK) - 1 });
        const kandydat: Potomek = { s, p, i, lnK, lnP, rodzina: rodzinaKlucz || `${m}|${rodz[p]}`, klucz: "", samotne };
        const cel = samotne > 0 ? otwarte : pelne;
        if (cel.wejdzie(kandydat)) cel.dodaj(kandydat);
      }
    }
    const nowe = [...pelne.el, ...otwarte.el].sort(lepszy);
    let samotnych = 0;
    const wybraneStany: Potomek[] = [];
    for (const x of nowe) {
      if (wybraneStany.length >= o.szerokosc) break;
      if (x.samotne > 0 && ++samotnych > limitSamotnych) continue;
      wybraneStany.push(x);
    }
    beam = wybraneStany.map((x) => {
      const m = we.zdarzenia[x.i]![0];
      const mecze = new Map(x.s.mecze);
      mecze.set(m, [...(x.s.mecze.get(m) ?? []), x.i]);
      const rodziny = new Set(x.s.rodziny);
      rodziny.add(x.rodzina);
      return { idx: [...x.s.idx, x.i], poz: x.p, lnK: x.lnK, lnP: x.lnP, mecze, rodziny, samotne: x.samotne };
    });
    if (pula.length - start > 4000) break;
  }
  if (pula.length > MAKS_PULI) {
    pula.sort((a, b) => b.lnP - a.lnP || b.value - a.value);
    pula.length = MAKS_PULI;
  }
  return { zdarzen: zdarzen.length, kandydatow: kand.length, meczow: meczeK.size };
}

function zlozRaz(f: Filtr, teraz: Date, opcje: Opcje, probki: Probki, weModelu: WejscieK, bezMeczow?: Set<number>): WynikRaz {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const we = weModelu;
  const o = { ...DOMYSLNE, ...opcje };
  const pr = probki;
  const sym0 = pr.symulacji;
  const pula: Wpis[] = [];
  // przebiegi z ostrzejszymi wariantami tylko dla najlepszego kuponu; brakujące alternatywy (bezMeczow) jednym przebiegiem
  const [glowny, ...reszta] = bezMeczow ? [f] : warianty(f);
  const staty = przeszukaj(glowny!, teraz, o, pr, we, pula, bezMeczow);
  for (const v of reszta) przeszukaj(v, teraz, o, pr, we, pula);

  const klucze = new Map<Wpis, string>();
  const klucz = (x: Wpis) => {
    let k = klucze.get(x);
    if (k === undefined) {
      x.idx = [...x.s.idx, x.i].sort((a, b) => a - b);
      klucze.set(x, (k = x.idx.join(",")));
    }
    return k;
  };
  const posortowane = pula.sort((a, b) => {
    const dp = Math.exp(b.lnP) - Math.exp(a.lnP);
    if (Math.abs(dp) >= 0.0005) return dp;
    return b.value - a.value || b.lnP - a.lnP || klucz(a).localeCompare(klucz(b));
  });
  const wybrane: number[][] = [];
  const meczeWybranych: Set<number>[] = [];
  const widziane = new Set<string>();
  for (const k of posortowane) {
    if (wybrane.length > o.alternatyw) break;
    // ten sam kupon z kilku przebiegów: liczy się raz
    const kk = klucz(k);
    if (widziane.has(kk)) continue;
    widziane.add(kk);
    const idx = k.idx!;
    const mk = meczeKuponu(we, idx);
    // każdy kupon gra inne mecze: alternatywa nie ma żadnego meczu najlepszego kuponu ani drugiej alternatywy
    const ok = wybrane.every((x, j) => rozneOdSiebie(x, idx) && bezWspolnychMeczow(mk, meczeWybranych[j]!));
    if (ok) {
      wybrane.push(idx);
      meczeWybranych.push(mk);
    }
  }
  // Pula z jednego przeszukania często krąży wokół tych samych meczów. Brakującą alternatywę szukamy jeszcze raz
  // bez meczów już wybranych kuponów (najlepszy kupon z tej reszty). Nie da się → mniej alternatyw, jak dotąd.
  while (!bezMeczow && wybrane.length && wybrane.length <= o.alternatyw) {
    const zajete = new Set(meczeWybranych.flatMap((m) => [...m]));
    const idx = zlozRaz(f, teraz, { ...opcje, alternatyw: 0 }, pr, we, zajete).idx[0];
    if (!idx) break;
    wybrane.push(idx);
    meczeWybranych.push(meczeKuponu(we, idx));
  }
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    idx: wybrane,
    kupony: wybrane.map((idx) => zbudujKupon(we, pr, idx)),
    ...staty,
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
      ...(m.betbuilder && !m.sprawdzony ? { kurs_orientacyjny: true } : {}),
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
