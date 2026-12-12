// Zakładka Statystyki meczu: słupki z ostatnich 10 meczów drużyny i średnia, do której się odnoszą (decyzja autora
// 2026-12-12). Średnie są gotowe w pliku meczu (docs/kontrakty/typy.md, liczy je beatbuka/model/pokrycia.py):
// - liga: mecze rozgrywek tego meczu z ostatnich 400 dni, jedna wspólna średnia na drużynę w meczu,
// - druzyna: do 10 ostatnich meczów drużyny ze statystyką, dom i wyjazd razem,
// - miejsce: do 5 ostatnich meczów gospodarza u siebie albo gościa na wyjeździe,
// - rywal: ile w ostatnich (do 10) meczach dzisiejszego rywala miały drużyny grające przeciw niemu.
import type { Para, StatystykaMeczu, Szczegoly, WierszFormy } from '../typy';

export const STATY_POKAZ = ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone', 'obrony'] as const;
/** Średnia ligi z mniejszej próby (np. puchar) to szum: nie pokazujemy jej. */
export const MIN_LIGA = 20;
/** Tyle ostatnich meczów widać na wykresie. */
export const MECZE_WYKRESU = 10;

export type Strona = 'g' | 'a';
/** Kolejność na liście wyboru; pierwsza jest domyślna (decyzja autora 2026-12-12: średnia drużyny). */
export const ODNIESIENIA = ['druzyna', 'liga', 'miejsce', 'rywal'] as const;
export type Odniesienie = (typeof ODNIESIENIA)[number];

export interface Srednia {
  /** Faktycznie użyta średnia (przy za małej próbie ligi: „druzyna”, choć wybrano „liga”). */
  rodzaj: Odniesienie;
  wartosc: number;
  /** Z ilu meczów jest średnia. */
  n: number;
}

const srednia = (rodzaj: Odniesienie, wartosc: number | null | undefined, n: number | null | undefined): Srednia | null =>
  wartosc != null && Number.isFinite(wartosc) && (n ?? 0) > 0 ? { rodzaj, wartosc, n: n! } : null;

/**
 * Wspólna średnia ligi na drużynę w meczu (decyzja autora 2026-12-12). Plik ma osobno średnią gospodarzy i gości z tych
 * samych meczów, więc wspólna to średnia tych dwóch liczb. Ta sama dla obu drużyn, „zdobyte” i „stracone”. Null poniżej MIN_LIGA.
 */
export function sredniaLigi(st: StatystykaMeczu | null | undefined): Srednia | null {
  const l = st?.liga;
  return l && l.n >= MIN_LIGA ? srednia('liga', (l.gospodarz + l.gosc) / 2, l.n) : null;
}

/** Wybrana średnia bez zastępowania innej; null = brak danych. */
export function sredniaStatystyki(st: StatystykaMeczu | null | undefined, strona: Strona, rodzaj: Odniesienie): Srednia | null {
  if (!st) return null;
  switch (rodzaj) {
    case 'liga':
      return sredniaLigi(st);
    case 'druzyna':
      return srednia('druzyna', st[strona]?.za, st[strona]?.n);
    case 'miejsce':
      return strona === 'g' ? srednia('miejsce', st.g?.za_dom, st.g?.n_dom) : srednia('miejsce', st.a?.za_wyj, st.a?.n_wyj);
    case 'rywal': {
      const r = strona === 'g' ? st.a : st.g;
      return srednia('rywal', r?.przeciw, r?.n);
    }
  }
}

/** Średnia na wykres: gdy liga ma za małą próbę, średnia drużyny (`rodzaj` mówi, której użyto). */
export const sredniaWykresu = (st: StatystykaMeczu | null | undefined, strona: Strona, rodzaj: Odniesienie): Srednia | null =>
  sredniaStatystyki(st, strona, rodzaj) ?? (rodzaj === 'liga' ? sredniaStatystyki(st, strona, 'druzyna') : null);

/** Średnie do listy wyboru: tylko te, które mają dane dla co najmniej jednej drużyny i statystyki. */
export function dostepneOdniesienia(staty: Szczegoly['statystyki']): Odniesienie[] {
  return ODNIESIENIA.filter((o) => STATY_POKAZ.some((s) => sredniaStatystyki(staty[s], 'g', o) || sredniaStatystyki(staty[s], 'a', o)));
}

export interface Slupek {
  data: string;
  rywal: string;
  dom: boolean;
  /** Wartość tej drużyny w meczu; null = brak danych (to nie jest zero). */
  wartosc: number | null;
}

/** Ostatnie mecze drużyny od najstarszego do najnowszego (w pliku najnowsze są pierwsze) z jej własną wartością statystyki. */
export function slupkiDruzyny(wiersze: WierszFormy[] | undefined, stat: string): Slupek[] {
  return (wiersze ?? [])
    .slice(0, MECZE_WYKRESU)
    .reverse()
    .map((w) => {
      const p = w[stat];
      const v = Array.isArray(p) && p.length === 2 ? (p as Para)[0] : null;
      return { data: w.data, rywal: w.rywal, dom: w.dom, wartosc: typeof v === 'number' && Number.isFinite(v) ? v : null };
    });
}

/** Słupek pokrywa średnią, gdy jest jej równy albo wyższy (średnia bez zaokrąglania do wyświetlenia). Null bez danych. */
export const pokrywa = (wartosc: number | null, s: Srednia | null): boolean | null => (wartosc == null || !s ? null : wartosc >= s.wartosc);

/** Licznik „7/10”: mecze, w których drużyna pokryła średnią, z meczów z danymi. Null, gdy nie ma średniej albo meczów. */
export function pokrycieSredniej(slupki: Slupek[], s: Srednia | null): { trafione: number; mecze: number } | null {
  const zDanymi = slupki.filter((x) => pokrywa(x.wartosc, s) != null);
  return zDanymi.length ? { trafione: zDanymi.filter((x) => pokrywa(x.wartosc, s)).length, mecze: zDanymi.length } : null;
}
