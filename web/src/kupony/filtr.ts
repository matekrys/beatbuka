// Filtry ekranu Kupony → filtr algorytmu (kupony/kupony.ts).
import { MAKS_BB, MIN_KURS_ZDARZENIA, MIN_PEWNOSC, OPCJE_BB, PROGI_PEWNOSCI, PRZEDZIALY, oknoCzasu, type Filtr, type Model, type RodzajKuponu } from '../../../kupony/kupony.ts';
import { MIN_KURS_DO, MIN_KURS_OD, minKursPoprawny } from '../logika/minKurs';

export { MIN_KURS_DO, MIN_KURS_OD, minKursPoprawny };
import type { Okno } from '../logika/filtry';
import type { Grupa } from '../logika/format';

/** Filtry ekranu Kupony (osobne od Typów: inne domyślne, inne pola). */
export interface FiltryKuponow {
  przedzial: '2.5-3.5' | '3.5-5' | '5-10' | '100+' | 'wlasny';
  wlasnyOd: number;
  wlasnyDo: number | null;
  okno: Okno;
  ligi: string[];
  grupy: Grupa[];
  maksZdarzen: number | null;
  minPewnosc: number;
  tylkoValue: boolean;
  /** Rodzaj kuponu: dowolny, tylko BetBuilder (grupy ≥ 2 zdarzeń z meczu) albo bez BetBuildera. */
  rodzaj: RodzajKuponu;
  /** Minimalny kurs zdarzenia (1,01–5,00); NaN = błędny wpis (kupony się nie liczą). */
  minKurs: number;
  /** Najwięcej zdarzeń w jednej grupie BetBuilder: 2 (domyślnie), 3 albo 4. */
  maksBB: number;
}
export const FILTRY_KUPONOW: FiltryKuponow = {
  przedzial: '2.5-3.5', wlasnyOd: 2, wlasnyDo: 2.5, okno: '72h', ligi: [], grupy: [], maksZdarzen: null, minPewnosc: MIN_PEWNOSC,
  tylkoValue: false, rodzaj: 'dowolny', minKurs: MIN_KURS_ZDARZENIA, maksBB: MAKS_BB,
};

/** Progi pewności na Kuponach, te same w obu modelach (decyzja autora 2026-12-09): od 70% do 90%, bez „dowolna”. */
export const PROGI_KUPONOW: readonly number[] = PROGI_PEWNOSCI;
/** Opcje pola „Zdarzeń w BetBuilderze”. */
export const OPCJE_MAKS_BB: readonly number[] = OPCJE_BB;

/** Próg pewności z pamięci przeglądarki → próg z listy: „dowolna” (0) i wszystko poniżej 70% → 70%, inne w dół do progu. */
export function naprawProg(x: unknown): number {
  const p = typeof x === 'number' && Number.isFinite(x) ? x : MIN_PEWNOSC;
  return [...PROGI_KUPONOW].reverse().find((g) => p >= g - 1e-9) ?? PROGI_KUPONOW[0]!;
}

/** Grupy filtra strony → grupy rynków z kontraktu Etapu 3. */
const GRUPY_KONTRAKTU: Record<Grupa, string[]> = {
  wynik: ['wynik'],
  gole: ['gole'],
  rozne: ['rozne'],
  kartki: ['kartki'],
  strzaly: ['strzaly', 'celne'],
  inne: ['faule', 'spalone', 'obrony'],
};

const RODZAJE: RodzajKuponu[] = ['dowolny', 'tylko', 'bez'];
const OKNA_KUP: Okno[] = ['dzis', '24h', '72h'];
const GRUPY_KUP = Object.keys(GRUPY_KONTRAKTU) as Grupa[];
const liczbaLub = <T,>(x: unknown, dom: T): number | T => (typeof x === 'number' && Number.isFinite(x) ? x : dom);

/**
 * Filtry Kuponów z pamięci przeglądarki → poprawny stan. Każde pole spoza dozwolonych wartości (stara wersja strony,
 * „null” po zapisaniu NaN z niedokończonego wpisu, obcy klucz) wraca do wartości domyślnej, żeby ekran nie utknął
 * bez możliwości policzenia kuponów. Stare `betbuilder: false` → „Bez BetBuildera”. Pewność „dowolna” i poniżej 70%
 * (do 2026-12-09) → od 70%.
 */
export function naprawFiltryKuponow(x: unknown): FiltryKuponow {
  const d = FILTRY_KUPONOW;
  if (!x || typeof x !== 'object') return { ...d };
  const o = x as Record<string, unknown>;
  const przedzial = [...PRZEDZIALY.map((p) => p.id), 'wlasny'].includes(o.przedzial as string) ? (o.przedzial as FiltryKuponow['przedzial']) : d.przedzial;
  const wlasnyDo = o.wlasnyDo === null ? null : liczbaLub(o.wlasnyDo, d.wlasnyDo);
  const minKurs = liczbaLub(o.minKurs, d.minKurs);
  const maks = o.maksZdarzen === null ? null : liczbaLub(o.maksZdarzen, d.maksZdarzen);
  return {
    przedzial,
    wlasnyOd: liczbaLub(o.wlasnyOd, d.wlasnyOd),
    wlasnyDo,
    okno: OKNA_KUP.includes(o.okno as Okno) ? (o.okno as Okno) : d.okno,
    ligi: Array.isArray(o.ligi) ? o.ligi.filter((l): l is string => typeof l === 'string') : d.ligi,
    grupy: Array.isArray(o.grupy) ? o.grupy.filter((g): g is Grupa => GRUPY_KUP.includes(g as Grupa)) : d.grupy,
    maksZdarzen: maks,
    minPewnosc: naprawProg(o.minPewnosc),
    tylkoValue: typeof o.tylkoValue === 'boolean' ? o.tylkoValue : d.tylkoValue,
    rodzaj: RODZAJE.includes(o.rodzaj as RodzajKuponu) ? (o.rodzaj as RodzajKuponu) : o.betbuilder === false ? 'bez' : d.rodzaj,
    minKurs: minKursPoprawny(minKurs) ? minKurs : d.minKurs,
    maksBB: OPCJE_MAKS_BB.includes(o.maksBB as number) ? (o.maksBB as number) : d.maksBB,
  };
}

export const WLASNY_MIN = 1.1;
export const WLASNY_MAX = 100_000;

export function przedzialKursu(f: FiltryKuponow): { od: number; do: number | null; nazwa: string } | null {
  if (f.przedzial !== 'wlasny') {
    const p = PRZEDZIALY.find((x) => x.id === f.przedzial)!;
    return { od: p.od, do: p.do, nazwa: p.nazwa };
  }
  const od = f.wlasnyOd;
  const do_ = f.wlasnyDo;
  if (!Number.isFinite(od) || od < WLASNY_MIN || od > WLASNY_MAX) return null;
  if (do_ != null && (!Number.isFinite(do_) || do_ <= od || do_ > WLASNY_MAX)) return null;
  const l = (x: number) => x.toLocaleString('pl-PL', { maximumFractionDigits: 2 });
  return { od, do: do_, nazwa: do_ == null ? `${l(od)}+` : `${l(od)}–${l(do_)}` };
}

export function filtrAlgorytmu(f: FiltryKuponow, teraz: Date, model: Model = 'stat'): Filtr | null {
  const p = przedzialKursu(f);
  if (!p || !minKursPoprawny(f.minKurs)) return null;
  return {
    od: p.od,
    do: p.do,
    okno: oknoCzasu(f.okno, teraz),
    ligi: f.ligi.length ? f.ligi : null,
    grupy: f.grupy.length ? f.grupy.flatMap((g) => GRUPY_KONTRAKTU[g] ?? []) : null,
    maksZdarzen: f.maksZdarzen,
    // ten sam próg w obu modelach; naprawProg chroni przed starym „dowolna” także tu (np. stan sprzed odczytu)
    minPewnosc: naprawProg(f.minPewnosc),
    tylkoValue: f.tylkoValue,
    // kontrola rynkiem zawsze włączona w kuponach (decyzja autora); historia obu drużyn: już w kupony.json
    // Model pokryć: kontroli rynkiem nie ma (pewność nie pochodzi z modelu ani z rynku), więc flaga brak_rynku nie wyklucza
    bezBrakuRynku: model === 'stat',
    betbuilder: f.rodzaj !== 'bez',
    superbets: f.rodzaj,
    // BetBuilder: zdarzenia bez kontroli rynkiem dozwolone w grupie meczu, gdy wszystkie okna pokryć ≥ 70% (decyzja 2026-12-03)
    sbBezRynku: true,
    model,
    minKurs: f.minKurs,
    maksBB: f.maksBB,
  };
}

/** Liczba w polskim zapisie („2,45”, „2.45”) → number; NaN, gdy to nie liczba. */
export function czytajLiczbe(s: string): number {
  const t = s.trim().replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** „1 na 71” dla małych szans (poniżej 20%). */
export function jedenNa(szansa: number): string | null {
  if (!(szansa > 0) || szansa >= 0.2) return null;
  const n = 1 / szansa;
  return (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n)).toLocaleString('pl-PL');
}
