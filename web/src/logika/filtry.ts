import type { Indeks, MeczNaglowek, TypWIndeksie } from '../typy';
import { dzienPL, grupaRynku, type Grupa } from './format';
import { MIN_KURS_DOMYSLNY, minKursPoprawny } from './minKurs';
import { widokModelu, type Model } from './model';

export type Okno = 'dzis' | '24h' | '72h';
/** Okna pokryć w kolejności `pokrycia_okna` (kontrakt Etapu 3); `srednia` = średnia pokryć. */
export const SORT_OKNA = ['f5', 'f10', 'dw5', 'dw10', 'h2h', 'gorna'] as const;
export type SortOkna = (typeof SORT_OKNA)[number] | 'srednia';
export type Sort = 'pewnosc' | 'value' | 'kurs' | 'start' | SortOkna;
export interface Filtry {
  okno: Okno;
  ligi: string[];
  grupy: Grupa[];
  minPewnosc: number;
  tylkoValue: boolean;
  sort: Sort;
  /** Minimalny kurs zdarzenia (1,01–5,00), osobny od Kuponów; NaN = błędny wpis (lista bez tego progu, z komunikatem). */
  minKurs: number;
}
export const FILTRY_DOMYSLNE: Filtry = { okno: '72h', ligi: [], grupy: [], minPewnosc: 0, tylkoValue: false, sort: 'pewnosc', minKurs: MIN_KURS_DOMYSLNY };

/** Filtry Typów z pamięci przeglądarki: pola spoza dozwolonych wartości wracają do domyślnych. */
export function naprawFiltry(x: unknown): Filtry {
  const d = FILTRY_DOMYSLNE;
  if (!x || typeof x !== 'object') return { ...d };
  const o = x as Record<string, unknown>;
  const sorty: Sort[] = ['pewnosc', 'value', 'kurs', 'start', ...SORT_OKNA, 'srednia'];
  return {
    okno: (['dzis', '24h', '72h'] as Okno[]).includes(o.okno as Okno) ? (o.okno as Okno) : d.okno,
    ligi: Array.isArray(o.ligi) ? o.ligi.filter((l): l is string => typeof l === 'string') : d.ligi,
    grupy: Array.isArray(o.grupy) ? (o.grupy.filter((g) => typeof g === 'string') as Grupa[]) : d.grupy,
    minPewnosc: typeof o.minPewnosc === 'number' && Number.isFinite(o.minPewnosc) ? o.minPewnosc : d.minPewnosc,
    tylkoValue: typeof o.tylkoValue === 'boolean' ? o.tylkoValue : d.tylkoValue,
    sort: sorty.includes(o.sort as Sort) ? (o.sort as Sort) : d.sort,
    minKurs: minKursPoprawny(o.minKurs as number) ? (o.minKurs as number) : d.minKurs,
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
}

/** Udział trafień okna pokryć (0–1) do sortowania; brak okna = −1 (na koniec). Przy równym udziale wyżej większa próba. */
export function udzialOkna(t: Pick<TypWIndeksie, 'pokrycia_okna' | 'srednia_pokryc'>, okno: SortOkna): number {
  if (okno === 'srednia') return t.srednia_pokryc ?? -1;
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

export function filtrujTypy(ind: Indeks, f: Filtry, podatek: number, teraz: Date = new Date(), model: Model = 'stat'): TypZMeczem[] {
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
    out.push({ ...t, m, value, pm: w.pewnosc, v12: w.value12 });
  }
  const p = (x: TypZMeczem) => x.pm;
  const okno = (o: SortOkna) => (a: TypZMeczem, b: TypZMeczem) => udzialOkna(b, o) - udzialOkna(a, o) || p(b) - p(a);
  const por: Record<Sort, (a: TypZMeczem, b: TypZMeczem) => number> = {
    ...(Object.fromEntries([...SORT_OKNA, 'srednia' as const].map((o) => [o, okno(o)])) as Record<SortOkna, (a: TypZMeczem, b: TypZMeczem) => number>),
    pewnosc: (a, b) => p(b) - p(a) || b.value - a.value,
    value: (a, b) => b.value - a.value || p(b) - p(a),
    kurs: (a, b) => b.kurs - a.kurs || p(b) - p(a),
    start: (a, b) => a.m.start_utc.localeCompare(b.m.start_utc) || p(b) - p(a),
  };
  // Zdarzenia z flagą „podejrzane” (Etap 3) zawsze na końcu, w obrębie grup zwykły porządek.
  const podejrzane = (x: TypZMeczem) => (x.flagi?.includes('podejrzane') ? 1 : 0);
  const sort = por[f.sort] ?? por.pewnosc;
  return out.sort((a, b) => podejrzane(a) - podejrzane(b) || sort(a, b));
}
