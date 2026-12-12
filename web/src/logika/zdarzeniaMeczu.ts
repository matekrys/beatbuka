// Lista zdarzeń na ekranie meczu (zakładka Typy). Od 2026-12-11 (decyzja autora): jedna wspólna lista wszystkich
// zdarzeń meczu bez podziału na grupy rynków, domyślnie po pewności malejąco. Od 2026-12-12 te same filtry co na
// Pokryciach i w Meczach (bez okresu i lig): reguła `zdarzeniePrzezFiltr`, sortowanie `sortujTypy`.
import type { PlikMeczu } from '../typy';
import { slowaSzukania, sortujTypy, zdarzeniePrzezFiltr, type Filtry, type Kierunek, type Sort, type TypZMeczem } from './filtry';
import { grupaRynku, type Grupa } from './format';
import { widokModelu, type Model } from './model';

/** Tyle wierszy widać przed „Pokaż wszystkie (N)”. */
export const POKAZ_MECZU = 12;

/** Sortowanie listy meczu: osobne od zapamiętanych filtrów, wraca do domyślnego przy przejściu na inny mecz. */
export interface SortMeczu {
  sort: Sort;
  kierunek: Kierunek;
}
export const SORT_DOMYSLNY: SortMeczu = { sort: 'pewnosc', kierunek: 'malejaco' };

export interface ListaMeczu {
  typy: TypZMeczem[];
  /** Ile zdarzeń przechodzi pozostałe filtry w każdej grupie rynków (liczniki na chipach). */
  wGrupach: Partial<Record<Grupa, number>>;
  /** Ile zdarzeń meczu ma pewność w wybranym modelu (0 = mecz bez danych, a nie za ostre filtry). */
  wszystkich: number;
}

/** Zdarzenia meczu w wybranym modelu po filtrach i sortowaniu. Value zawsze bez podatku (jak Pokrycia). */
export function listaMeczu(d: Pick<PlikMeczu, 'mecz' | 'typy' | 'rynki'>, model: Model, f: Filtry, s: SortMeczu = SORT_DOMYSLNY, szukaj = ''): ListaMeczu {
  const k = { rynki: d.rynki, model, slowa: slowaSzukania(szukaj) };
  const bezGrup: Filtry = { ...f, grupy: [] };
  const typy: TypZMeczem[] = [];
  const wGrupach: Partial<Record<Grupa, number>> = {};
  let wszystkich = 0;
  for (const t of d.typy) {
    const r = d.rynki[t.rynek];
    if (!r || !widokModelu(t, model)) continue;
    wszystkich++;
    const x = zdarzeniePrzezFiltr(t, d.mecz, bezGrup, k);
    if (!x) continue;
    const g = grupaRynku(r);
    wGrupach[g] = (wGrupach[g] ?? 0) + 1;
    if (!f.grupy.length || f.grupy.includes(g)) typy.push(x);
  }
  return { typy: sortujTypy(typy, s.sort, s.kierunek), wGrupach, wszystkich };
}
