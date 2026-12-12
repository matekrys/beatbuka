// Filtry ekranu Kupony → filtr algorytmu (kupony/kupony.ts).
import { BB_DOWOLNIE, CELE, MAKS_BB, MIN_KURS_ZDARZENIA, MIN_PEWNOSC, OPCJE_BB, PROGI_PEWNOSCI, oknaCelu, oknoCzasu, type Filtr, type Model, type RodzajKuponu } from '../../../kupony/kupony.ts';
import { MIN_KURS_DO, MIN_KURS_OD, STARE_DOMYSLNE_MIN_KURSU, minKursPoprawny } from '../logika/minKurs';

export { MIN_KURS_DO, MIN_KURS_OD, minKursPoprawny };
import type { Okno } from '../logika/filtry';
import type { Grupa } from '../logika/format';

/**
 * Filtry ekranu Kupony (osobne od Typów). Od 2026-12-11 („pyk pyk”, decyzja autora): na wierzchu model, cel kursu
 * (~2,5 / ~3,5 / ~5 / własny) i termin; reszta pod „Więcej ustawień” ze stałymi domyślnymi.
 */
export interface FiltryKuponow {
  /** Cel kursu łącznego: kupon w [cel, cel +15%], a gdy tam nic nie ma, w ±15%. */
  cel: '2.5' | '3.5' | '5' | 'wlasny';
  /** Własny cel kursu (jedna liczba); NaN = błędny wpis. */
  wlasnyCel: number;
  okno: Okno;
  ligi: string[];
  grupy: Grupa[];
  maksZdarzen: number | null;
  /** Pewność zdarzeń: „auto” (najwyższy próg 90 → 70%, przy którym jest kupon) albo stały próg 70–90%. */
  minPewnosc: number | 'auto';
  tylkoValue: boolean;
  /** Rodzaj kuponu: dowolny, tylko BetBuilder (grupy ≥ 2 zdarzeń z meczu) albo bez BetBuildera. */
  rodzaj: RodzajKuponu;
  /** Minimalny kurs zdarzenia (1,01–5,00); NaN = błędny wpis (kupony się nie liczą). */
  minKurs: number;
  /** Najwięcej zdarzeń w jednej grupie BetBuilder: „Dowolnie” (BB_DOWOLNIE = 0, domyślnie od 2026-12-11), 2, 3 albo 4. */
  maksBB: number;
  /**
   * Wersja domyślnych (2 od 2026-12-11: „Zdarzeń w BetBuilderze” domyślnie „Dowolnie”). Zapis bez niej pochodzi ze
   * starszej strony, gdzie domyślne było „do 2”: tej wartości nie da się odróżnić od wybranej ręcznie, więc „do 2”
   * ze starego zapisu przechodzi na „Dowolnie” (decyzja autora); „do 3” i „do 4” zostają.
   */
  wersja?: number;
}
export const WERSJA_FILTROW_KUPONOW = 2;
export const FILTRY_KUPONOW: FiltryKuponow = {
  cel: '2.5', wlasnyCel: 2, okno: '72h', ligi: [], grupy: [], maksZdarzen: null, minPewnosc: 'auto',
  tylkoValue: false, rodzaj: 'dowolny', minKurs: MIN_KURS_ZDARZENIA, maksBB: BB_DOWOLNIE, wersja: WERSJA_FILTROW_KUPONOW,
};
/** Pola na wierzchu ekranu; reszta (bez nich) liczy się do „Więcej ustawień (N zmienionych)”. */
export const POLA_NA_WIERZCHU: readonly (keyof FiltryKuponow)[] = ['cel', 'wlasnyCel', 'okno'];

/** Ile ustawień spod „Więcej ustawień” różni się od domyślnych (podatek jest w ustawieniach, liczy się osobno). */
export function ileZmienionych(f: FiltryKuponow): number {
  return (Object.keys(FILTRY_KUPONOW) as (keyof FiltryKuponow)[]).filter(
    (k) => !POLA_NA_WIERZCHU.includes(k) && JSON.stringify(f[k]) !== JSON.stringify(FILTRY_KUPONOW[k]),
  ).length;
}

/** Progi pewności na Kuponach, te same w obu modelach (decyzja autora 2026-12-09): od 70% do 90%, bez „dowolna”. */
export const PROGI_KUPONOW: readonly number[] = PROGI_PEWNOSCI;
/** Opcje pola „Zdarzeń w BetBuilderze”: „Dowolnie” (0), potem „do 2”, „do 3”, „do 4”. */
export const OPCJE_MAKS_BB: readonly number[] = [BB_DOWOLNIE, ...OPCJE_BB];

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
const CELE_KUP: FiltryKuponow['cel'][] = [...CELE.map((c) => c.id), 'wlasny'];
const liczbaLub = <T,>(x: unknown, dom: T): number | T => (typeof x === 'number' && Number.isFinite(x) ? x : dom);

/**
 * Filtry Kuponów z pamięci przeglądarki → poprawny stan. Każde pole spoza dozwolonych wartości (stara wersja strony,
 * „null” po zapisaniu NaN z niedokończonego wpisu, obcy klucz) wraca do wartości domyślnej, żeby ekran nie utknął
 * bez możliwości policzenia kuponów. Stare `betbuilder: false` → „Bez BetBuildera”.
 */
export function naprawFiltryKuponow(x: unknown): FiltryKuponow {
  const d = FILTRY_KUPONOW;
  if (!x || typeof x !== 'object') return { ...d };
  const o = x as Record<string, unknown>;
  const minKurs = liczbaLub(o.minKurs, d.minKurs);
  const maks = o.maksZdarzen === null ? null : liczbaLub(o.maksZdarzen, d.maksZdarzen);
  return {
    cel: CELE_KUP.includes(o.cel as FiltryKuponow['cel']) ? (o.cel as FiltryKuponow['cel']) : d.cel,
    wlasnyCel: liczbaLub(o.wlasnyCel, d.wlasnyCel),
    okno: OKNA_KUP.includes(o.okno as Okno) ? (o.okno as Okno) : d.okno,
    ligi: Array.isArray(o.ligi) ? o.ligi.filter((l): l is string => typeof l === 'string') : d.ligi,
    grupy: Array.isArray(o.grupy) ? o.grupy.filter((g): g is Grupa => GRUPY_KUP.includes(g as Grupa)) : d.grupy,
    maksZdarzen: maks,
    minPewnosc: o.minPewnosc === 'auto' || o.minPewnosc === undefined ? 'auto' : naprawProg(o.minPewnosc),
    tylkoValue: typeof o.tylkoValue === 'boolean' ? o.tylkoValue : d.tylkoValue,
    rodzaj: RODZAJE.includes(o.rodzaj as RodzajKuponu) ? (o.rodzaj as RodzajKuponu) : o.betbuilder === false ? 'bez' : d.rodzaj,
    minKurs: minKursPoprawny(minKurs) ? minKurs : d.minKurs,
    maksBB:
      OPCJE_MAKS_BB.includes(o.maksBB as number) && !(o.wersja !== WERSJA_FILTROW_KUPONOW && o.maksBB === MAKS_BB)
        ? (o.maksBB as number)
        : d.maksBB,
    wersja: WERSJA_FILTROW_KUPONOW,
  };
}

/**
 * Filtry z wersji sprzed 2026-12-11 (klucz kupony.v3: przedziały od–do, pewność 70% i min. kurs 1,20 domyślnie) → nowe.
 * Wartości równe dawnym domyślnym nie były ustawione ręcznie, więc dostają nowe domyślne (pewność „Automatyczna”,
 * min. kurs 1,15); ręcznie ustawione zostają. Przedział → najbliższy cel (100+ → ~5, własny od → własny cel).
 */
export function zWersji3(x: unknown): FiltryKuponow {
  if (!x || typeof x !== 'object') return { ...FILTRY_KUPONOW };
  const o = x as Record<string, unknown>;
  const cel: Record<string, FiltryKuponow['cel']> = { '2.5-3.5': '2.5', '3.5-5': '3.5', '5-10': '5', '100+': '5', wlasny: 'wlasny' };
  const p = typeof o.minPewnosc === 'number' ? naprawProg(o.minPewnosc) : null;
  return naprawFiltryKuponow({
    ...o,
    cel: cel[o.przedzial as string] ?? FILTRY_KUPONOW.cel,
    wlasnyCel: o.wlasnyOd,
    minPewnosc: p == null || Math.abs(p - MIN_PEWNOSC) < 1e-9 ? 'auto' : p,
    minKurs: typeof o.minKurs === 'number' && STARE_DOMYSLNE_MIN_KURSU.some((k) => Math.abs(k - (o.minKurs as number)) < 1e-9) ? MIN_KURS_ZDARZENIA : o.minKurs,
  });
}

export const WLASNY_MIN = 1.1;
export const WLASNY_MAX = 100_000;

/** Cel kursu z filtrów: liczba i nazwa „~2,5”; null = błędny własny cel. */
export function celKursu(f: FiltryKuponow): { cel: number; nazwa: string } | null {
  if (f.cel !== 'wlasny') {
    const c = CELE.find((x) => x.id === f.cel)!;
    return { cel: c.cel, nazwa: c.nazwa };
  }
  const c = f.wlasnyCel;
  if (!Number.isFinite(c) || c < WLASNY_MIN || c > WLASNY_MAX) return null;
  return { cel: c, nazwa: `~${c.toLocaleString('pl-PL', { maximumFractionDigits: 2 })}` };
}

/** Okna kursu łącznego celu do podpisu: „2,50–2,88” (najpierw) i „2,13–2,88” (gdy brak kuponu). */
export function zakresCelu(cel: number): { od: number; do: number } {
  const o = oknaCelu(cel)[0]!;
  return { od: o.od, do: o.do };
}

export function filtrAlgorytmu(f: FiltryKuponow, teraz: Date, model: Model = 'stat'): Filtr | null {
  const c = celKursu(f);
  if (!c || !minKursPoprawny(f.minKurs)) return null;
  const auto = f.minPewnosc === 'auto';
  return {
    od: c.cel,
    do: null,
    cel: c.cel,
    okno: oknoCzasu(f.okno, teraz),
    ligi: f.ligi.length ? f.ligi : null,
    grupy: f.grupy.length ? f.grupy.flatMap((g) => GRUPY_KONTRAKTU[g] ?? []) : null,
    maksZdarzen: f.maksZdarzen,
    // „Automatyczna”: algorytm próbuje progów 90 → 70%; stały próg: naprawProg chroni przed starym „dowolna”
    minPewnosc: auto ? MIN_PEWNOSC : naprawProg(f.minPewnosc),
    pewnoscAuto: auto,
    tylkoValue: f.tylkoValue,
    // kontrola rynkiem zawsze włączona w kuponach (decyzja autora); historia obu drużyn: już w kupony.json
    // Model pokryć: kontroli rynkiem nie ma (pewność nie pochodzi z modelu ani z rynku), więc flaga brak_rynku nie wyklucza
    bezBrakuRynku: model === 'stat',
    betbuilder: f.rodzaj !== 'bez',
    superbets: f.rodzaj,
    // zdarzenia bez kontroli rynkiem wypadają w algorytmie w obu modelach (decyzja 2026-12-09; kupony/bez-rynku.json)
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
