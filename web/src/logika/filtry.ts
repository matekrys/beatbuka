import type { Indeks, MeczNaglowek, TypWIndeksie } from '../typy';
import { dzienPL, grupaRynku, type Grupa } from './format';

export type Okno = 'dzis' | '24h' | '72h';
export type Sort = 'pewnosc' | 'value' | 'kurs' | 'start';
export interface Filtry {
  okno: Okno;
  ligi: string[];
  grupy: Grupa[];
  minPewnosc: number;
  tylkoValue: boolean;
  sort: Sort;
}
export const FILTRY_DOMYSLNE: Filtry = { okno: '72h', ligi: [], grupy: [], minPewnosc: 0, tylkoValue: false, sort: 'pewnosc' };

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
  value: number;
}

export function meczWOknie(m: MeczNaglowek, okno: Okno, teraz: Date): boolean {
  const t = Date.parse(m.start_utc);
  if (t <= teraz.getTime()) return false;
  if (okno === 'dzis') return dzienPL(m.start_utc) === dzienPL(teraz);
  const h = okno === '24h' ? 24 : 72;
  return t - teraz.getTime() <= h * 3_600_000;
}

export function filtrujTypy(ind: Indeks, f: Filtry, podatek: number, teraz: Date = new Date()): TypZMeczem[] {
  const mecze = new Map(ind.mecze.filter((m) => meczWOknie(m, f.okno, teraz)).map((m) => [m.id, m]));
  const ligi = new Set(f.ligi);
  const grupy = new Set(f.grupy);
  const out: TypZMeczem[] = [];
  for (const t of ind.typy) {
    const m = mecze.get(t.mecz);
    if (!m || t.pewnosc == null) continue;
    if (ligi.size && !ligi.has(m.liga)) continue;
    const r = ind.rynki[t.rynek];
    if (grupy.size && (!r || !grupy.has(grupaRynku(r)))) continue;
    if (t.pewnosc < f.minPewnosc) continue;
    const value = valueZTypu(t, podatek)!;
    if (f.tylkoValue && value <= 0) continue;
    out.push({ ...t, m, value });
  }
  const p = (x: TypZMeczem) => x.pewnosc ?? 0;
  const por: Record<Sort, (a: TypZMeczem, b: TypZMeczem) => number> = {
    pewnosc: (a, b) => p(b) - p(a) || b.value - a.value,
    value: (a, b) => b.value - a.value || p(b) - p(a),
    kurs: (a, b) => b.kurs - a.kurs || p(b) - p(a),
    start: (a, b) => a.m.start_utc.localeCompare(b.m.start_utc) || p(b) - p(a),
  };
  // Zdarzenia z flagą „podejrzane” (Etap 3) zawsze na końcu, w obrębie grup zwykły porządek.
  const podejrzane = (x: TypZMeczem) => (x.flagi?.includes('podejrzane') ? 1 : 0);
  return out.sort((a, b) => podejrzane(a) - podejrzane(b) || por[f.sort](a, b));
}
