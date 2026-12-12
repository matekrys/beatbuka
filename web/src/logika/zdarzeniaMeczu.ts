// Lista zdarzeń na ekranie meczu (zakładka Typy). Od 2026-12-11 (decyzja autora): jedna wspólna lista wszystkich
// zdarzeń meczu bez podziału na grupy rynków, domyślnie po pewności malejąco; filtr rynków chipami jak na Pokryciach
// (Wszystkie rynki / Wynik / Gole / Rożne / Kartki / Strzały / Inne), sortowanie po kolumnach z tą samą funkcją co
// Pokrycia (sortujTypy: klik w tę samą kolumnę odwraca kierunek). Kursy poniżej 1,15 schowane pod przyciskiem.
import type { PlikMeczu } from '../typy';
import { etykieta } from './etykieta';
import { sortujTypy, valueZTypu, type Kierunek, type Sort, type TypZMeczem } from './filtry';
import { grupaRynku, type Grupa } from './format';
import { widokModelu, type Model } from './model';

/** Kursy poniżej tego progu są schowane pod przyciskiem „Kursy poniżej 1,15 (N)”. */
export const KURS_MIN_MECZU = 1.15;
/** Tyle wierszy widać przed „Pokaż wszystkie (N)”. */
export const POKAZ_MECZU = 12;

export interface UstawieniaListy {
  /** Wybrane grupy rynków; pusta lista = wszystkie rynki. */
  grupy: Grupa[];
  /** Czy pokazać zdarzenia z kursem poniżej 1,15. */
  niskie: boolean;
  sort: Sort;
  kierunek: Kierunek;
}
export const LISTA_DOMYSLNA: UstawieniaListy = { grupy: [], niskie: false, sort: 'pewnosc', kierunek: 'malejaco' };

export interface ListaMeczu {
  typy: TypZMeczem[];
  /** Ile zdarzeń z kursem poniżej 1,15 jest schowanych (w wybranych rynkach). */
  niskich: number;
  /** Ile zdarzeń ma każda grupa rynków (liczniki na chipach, z niskimi kursami zgodnie z przełącznikiem). */
  wGrupach: Partial<Record<Grupa, number>>;
}

/** Zdarzenia meczu w wybranym modelu: filtr rynków, niskie kursy i sortowanie. Value zawsze bez podatku (jak Pokrycia). */
export function listaMeczu(d: Pick<PlikMeczu, 'mecz' | 'typy' | 'rynki'>, model: Model, u: UstawieniaListy): ListaMeczu {
  const grupy = new Set(u.grupy);
  const typy: TypZMeczem[] = [];
  const wGrupach: Partial<Record<Grupa, number>> = {};
  let niskich = 0;
  for (const t of d.typy) {
    const r = d.rynki[t.rynek];
    const w = widokModelu(t, model);
    if (!r || !w) continue;
    const g = grupaRynku(r);
    const niski = t.kurs < KURS_MIN_MECZU;
    if (u.niskie || !niski) wGrupach[g] = (wGrupach[g] ?? 0) + 1;
    if (grupy.size && !grupy.has(g)) continue;
    if (niski && !u.niskie) {
      niskich++;
      continue;
    }
    const value = model === 'stat' ? valueZTypu(t, 0)! : w.value;
    typy.push({ ...t, mecz: d.mecz.id, m: d.mecz, value, pm: w.pewnosc, v12: w.value12, nazwa: etykieta(t, d.rynki, d.mecz) });
  }
  return { typy: sortujTypy(typy, u.sort, u.kierunek), niskich, wGrupach };
}
