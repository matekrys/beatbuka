import type { Indeks, MeczNaglowek, TypWIndeksie } from '../typy';
import { etykieta, nazwaLigi } from './etykieta';
import { dzienPL, grupaRynku, type Grupa } from './format';
import { MIN_KURS_DOMYSLNY, STARE_DOMYSLNE_MIN_KURSU, minKursPoprawny } from './minKurs';
import { widokModelu, type Model } from './model';

export type Okno = 'dzis' | '24h' | '72h';
/** Okna pokryć w kolejności `pokrycia_okna` (kontrakt Etapu 3). Sortu po średniej pokryć nie ma (kolumna usunięta 2026-12-04). */
export const SORT_OKNA = ['f5', 'f10', 'dw5', 'dw10', 'h2h', 'gorna'] as const;
export type SortOkna = (typeof SORT_OKNA)[number];
export type Sort = 'pewnosc' | 'value' | 'kurs' | 'start' | 'zdarzenie' | SortOkna;
export type Kierunek = 'malejaco' | 'rosnaco';
/**
 * Kierunek po pierwszym kliknięciu nagłówka (drugie klik odwraca): liczby malejąco (najlepsze u góry),
 * start meczu rosnąco (najbliższe u góry), zdarzenie alfabetycznie A→Ż.
 */
export const kierunekPoczatkowy = (s: Sort): Kierunek => (s === 'start' || s === 'zdarzenie' ? 'rosnaco' : 'malejaco');
export interface Filtry {
  okno: Okno;
  ligi: string[];
  grupy: Grupa[];
  minPewnosc: number;
  tylkoValue: boolean;
  sort: Sort;
  kierunek: Kierunek;
  /** Minimalny kurs zdarzenia (1,01–5,00), osobny od Kuponów; NaN = błędny wpis (lista bez tego progu, z komunikatem). */
  minKurs: number;
  /**
   * Wersja domyślnych (2 od 2026-12-11, min. kurs 1,15). Zapis bez niej pochodzi ze starszej strony: min. kurs równy
   * dawnemu domyślnemu (1,20 albo 1,10) nie był ustawiony ręcznie i dostaje nowy domyślny.
   */
  wersja?: number;
}
export const WERSJA_FILTROW = 2;
export const FILTRY_DOMYSLNE: Filtry = { okno: '72h', ligi: [], grupy: [], minPewnosc: 0, tylkoValue: false, sort: 'pewnosc', kierunek: 'malejaco', minKurs: MIN_KURS_DOMYSLNY, wersja: WERSJA_FILTROW };

/** Filtry Typów z pamięci przeglądarki: pola spoza dozwolonych wartości wracają do domyślnych. */
export function naprawFiltry(x: unknown): Filtry {
  const d = FILTRY_DOMYSLNE;
  if (!x || typeof x !== 'object') return { ...d };
  const o = x as Record<string, unknown>;
  const sorty: Sort[] = ['pewnosc', 'value', 'kurs', 'start', 'zdarzenie', ...SORT_OKNA];
  const sort = sorty.includes(o.sort as Sort) ? (o.sort as Sort) : d.sort;
  return {
    okno: (['dzis', '24h', '72h'] as Okno[]).includes(o.okno as Okno) ? (o.okno as Okno) : d.okno,
    ligi: Array.isArray(o.ligi) ? o.ligi.filter((l): l is string => typeof l === 'string') : d.ligi,
    grupy: Array.isArray(o.grupy) ? (o.grupy.filter((g) => typeof g === 'string') as Grupa[]) : d.grupy,
    minPewnosc: typeof o.minPewnosc === 'number' && Number.isFinite(o.minPewnosc) ? o.minPewnosc : d.minPewnosc,
    tylkoValue: typeof o.tylkoValue === 'boolean' ? o.tylkoValue : d.tylkoValue,
    sort,
    kierunek: o.kierunek === 'malejaco' || o.kierunek === 'rosnaco' ? o.kierunek : kierunekPoczatkowy(sort),
    minKurs:
      minKursPoprawny(o.minKurs as number) && !(o.wersja !== WERSJA_FILTROW && STARE_DOMYSLNE_MIN_KURSU.some((k) => Math.abs(k - (o.minKurs as number)) < 1e-9))
        ? (o.minKurs as number)
        : d.minKurs,
    wersja: WERSJA_FILTROW,
  };
}

/** Value = pewność × kurs × (1 − podatek) − 1 (spec: Model). */
export const valueTypu = (p: number, kurs: number, podatek: number): number => p * kurs * (1 - podatek) - 1;

/** Value typu przy danym podatku: z modelu (value / value_12), a gdy brak, policzone. */
export function valueZTypu(t: { pewnosc: number | null; kurs: number; value?: number | null; value_12?: number | null }, podatek: number): number | null {
  if (t.pewnosc == null) return null;
  const z = podatek > 0 ? t.value_12 : t.value;
  return z ?? valueTypu(t.pewnosc, t.kurs, podatek);
}

export interface TypZMeczem extends TypWIndeksie {
  m: MeczNaglowek;
  /** Value w wybranym modelu (przy danym podatku). */
  value: number;
  /** Pewność w wybranym modelu. */
  pm: number;
  /** Value po podatku 12% w wybranym modelu (podpowiedź). */
  v12: number | null;
  /** Nazwa zdarzenia jak na ekranie (sortowanie po kolumnie Zdarzenie). */
  nazwa: string;
}

/** Tekst do wyszukiwania: małe litery, bez polskich znaków i akcentów (ł → l, ó → o, é → e). */
export const doSzukania = (x: string): string =>
  x.toLocaleLowerCase('pl').replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/** Czy typ pasuje do wpisu w wyszukiwarce: każde słowo wpisu w nazwach drużyn, zdarzeniu albo lidze. */
export function pasujeDoSzukania(slowa: string[], ...pola: string[]): boolean {
  if (!slowa.length) return true;
  const tekst = doSzukania(pola.join(' | '));
  return slowa.every((s) => tekst.includes(s));
}

/** Udział trafień okna pokryć (0–1) do sortowania; brak okna = −1 (na koniec). Przy równym udziale wyżej większa próba. */
export function udzialOkna(t: Pick<TypWIndeksie, 'pokrycia_okna'>, okno: SortOkna): number {
  const j = SORT_OKNA.indexOf(okno);
  const o = t.pokrycia_okna;
  const n = o?.[2 * j + 1] ?? 0;
  return o && n > 0 ? o[2 * j]! / n + n * 1e-6 : -1;
}

export function meczWOknie(m: MeczNaglowek, okno: Okno, teraz: Date): boolean {
  const t = Date.parse(m.start_utc);
  if (t <= teraz.getTime()) return false;
  if (okno === 'dzis') return dzienPL(m.start_utc) === dzienPL(teraz);
  const h = okno === '24h' ? 24 : 72;
  return t - teraz.getTime() <= h * 3_600_000;
}

export function filtrujTypy(ind: Indeks, f: Filtry, podatek: number, teraz: Date = new Date(), model: Model = 'stat', szukaj = ''): TypZMeczem[] {
  const slowa = doSzukania(szukaj).split(' ').filter(Boolean);
  const mecze = new Map(ind.mecze.filter((m) => meczWOknie(m, f.okno, teraz)).map((m) => [m.id, m]));
  const ligi = new Set(f.ligi);
  const grupy = new Set(f.grupy);
  const out: TypZMeczem[] = [];
  for (const t of ind.typy) {
    const m = mecze.get(t.mecz);
    const w = m ? widokModelu(t, model) : null;
    if (!m || !w) continue;
    if (ligi.size && !ligi.has(m.liga)) continue;
    const r = ind.rynki[t.rynek];
    if (grupy.size && (!r || !grupy.has(grupaRynku(r)))) continue;
    if (w.pewnosc < f.minPewnosc) continue;
    // błędny wpis min. kursu nie chowa listy: działa jak brak progu (komunikat przy polu)
    if (minKursPoprawny(f.minKurs) && t.kurs < f.minKurs - 1e-9) continue;
    const value = model === 'stat' ? valueZTypu(t, podatek)! : podatek > 0 ? w.value12! : w.value;
    if (f.tylkoValue && value <= 0) continue;
    const nazwa = etykieta(t, ind.rynki, m);
    if (slowa.length && !pasujeDoSzukania(slowa, m.gospodarz, m.gosc, nazwa, nazwaLigi(ind.ligi ?? {}, m.liga))) continue;
    out.push({ ...t, m, value, pm: w.pewnosc, v12: w.value12, nazwa });
  }
  return sortujTypy(out, f.sort, f.kierunek);
}

type Por = (a: TypZMeczem, b: TypZMeczem) => number;
const alfabet = new Intl.Collator('pl', { sensitivity: 'base', numeric: true });

/**
 * Sortowanie listy Typów po kolumnie w danym kierunku. Przy remisie zawsze wyżej większa pewność.
 * Zdarzenia z flagą „podejrzane” (Etap 3) zawsze na końcu, okno pokryć bez meczów też na końcu w obu kierunkach.
 */
export function sortujTypy(lista: TypZMeczem[], sort: Sort, kierunek: Kierunek = kierunekPoczatkowy(sort)): TypZMeczem[] {
  const p = (x: TypZMeczem) => x.pm;
  // porównania rosnąco; kierunek mnoży wynik
  const rosnaco: Record<Sort, Por> = {
    ...(Object.fromEntries(SORT_OKNA.map((o) => [o, (a: TypZMeczem, b: TypZMeczem) => udzialOkna(a, o) - udzialOkna(b, o)])) as Record<SortOkna, Por>),
    pewnosc: (a, b) => p(a) - p(b) || a.value - b.value,
    value: (a, b) => a.value - b.value,
    kurs: (a, b) => a.kurs - b.kurs,
    start: (a, b) => a.m.start_utc.localeCompare(b.m.start_utc),
    zdarzenie: (a, b) => alfabet.compare(a.nazwa, b.nazwa),
  };
  const znak = kierunek === 'rosnaco' ? 1 : -1;
  const por = rosnaco[sort] ?? rosnaco.pewnosc;
  const okno = (SORT_OKNA as readonly string[]).includes(sort) ? (sort as SortOkna) : null;
  const brakOkna = (x: TypZMeczem) => (okno && udzialOkna(x, okno) < 0 ? 1 : 0);
  const podejrzane = (x: TypZMeczem) => (x.flagi?.includes('podejrzane') ? 1 : 0);
  return lista.sort((a, b) => podejrzane(a) - podejrzane(b) || brakOkna(a) - brakOkna(b) || znak * por(a, b) || p(b) - p(a));
}
