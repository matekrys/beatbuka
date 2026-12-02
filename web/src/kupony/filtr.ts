// Filtry ekranu Kupony → filtr algorytmu (kupony/kupony.ts).
import { MIN_PEWNOSC, PRZEDZIALY, oknoCzasu, type Filtr } from '../../../kupony/kupony.ts';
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
  betbuilder: boolean;
}
export const FILTRY_KUPONOW: FiltryKuponow = {
  przedzial: '2.5-3.5', wlasnyOd: 2, wlasnyDo: 2.5, okno: '72h', ligi: [], grupy: [], maksZdarzen: null, minPewnosc: MIN_PEWNOSC,
  tylkoValue: false, betbuilder: true,
};

/** Grupy filtra strony → grupy rynków z kontraktu Etapu 3. */
const GRUPY_KONTRAKTU: Record<Grupa, string[]> = {
  wynik: ['wynik'],
  gole: ['gole'],
  rozne: ['rozne'],
  kartki: ['kartki'],
  strzaly: ['strzaly', 'celne'],
  inne: ['faule', 'spalone', 'obrony'],
};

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

export function filtrAlgorytmu(f: FiltryKuponow, teraz: Date): Filtr | null {
  const p = przedzialKursu(f);
  if (!p) return null;
  return {
    od: p.od,
    do: p.do,
    okno: oknoCzasu(f.okno, teraz),
    ligi: f.ligi.length ? f.ligi : null,
    grupy: f.grupy.length ? f.grupy.flatMap((g) => GRUPY_KONTRAKTU[g] ?? []) : null,
    maksZdarzen: f.maksZdarzen,
    minPewnosc: f.minPewnosc || null,
    tylkoValue: f.tylkoValue,
    // kontrola rynkiem zawsze włączona w kuponach (decyzja autora); historia obu drużyn: już w kupony.json
    bezBrakuRynku: true,
    betbuilder: f.betbuilder,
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
