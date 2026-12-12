// Ekran Mecze (strona startowa): lista meczów z kursami 1X2, insight „Najlepsze pokrycie”, ligi, filtry.
// Czyste funkcje bez DOM (testy: mecze.test.ts).
import type { Indeks, MeczNaglowek, TypWIndeksie } from '../typy';
import { etykieta, nazwaLigi } from './etykieta';
import { dzienPL } from './format';
import { MIN_KURS_DOMYSLNY } from './minKurs';
import { widokModelu, type Model } from './model';
import { maHistorie } from '../../../kupony/kupony.ts';
import { meczWOknie, minKursFiltra, pasujeDoSzukania, slowaSzukania, zawezaZdarzenia, zdarzeniePrzezFiltr, type Filtry } from './filtry';

/** Insight pokazujemy, gdy najlepsze zdarzenie meczu ma pewność od tego progu (decyzja autora: główna liczba = pewność). */
export const PROG_INSIGHTU = 0.8;
/** Filtr „Pokrycie ≥ 80%”: insight z pokryciem (Forma 5 obu drużyn) od tego udziału. */
export const PROG_POKRYCIA = 0.8;
/** Flagi, które wykluczają zdarzenie z insightu: bez kontroli rynkiem, podejrzane, bez statystyk (jak w kuponach). */
const FLAGI_BEZ_INSIGHTU = ['brak_rynku', 'podejrzane', 'brak_statystyk', 'mala_proba'];

export interface Insight {
  typ: TypWIndeksie;
  nazwa: string;
  /** Pewność w wybranym modelu (0–1). */
  pewnosc: number;
  /** Pokrycie Forma 5 (ostatnie 5 meczów każdej drużyny): [trafienia, mecze]; null bez historii. */
  pokrycie: [number, number] | null;
  kurs: number;
}

/**
 * „Najlepsze pokrycie” meczu: zdarzenie z najwyższą pewnością w wybranym modelu, z kontrolą rynkiem, bez zwrotu,
 * z historią obu drużyn (reguła kuponów) i kursem od minimalnego (1.15). Przy równej pewności wyżej wyższy kurs. Null, gdy najlepsze ma pewność poniżej 80%.
 */
export function najlepszeZdarzenie(typy: TypWIndeksie[], ind: Pick<Indeks, 'rynki'>, m: MeczNaglowek, model: Model, minKurs = MIN_KURS_DOMYSLNY): Insight | null {
  let best: { t: TypWIndeksie; p: number } | null = null;
  for (const t of typy) {
    if (t.kurs < minKurs - 1e-9 || t.zwrot > 0) continue;
    if (t.flagi?.some((f) => FLAGI_BEZ_INSIGHTU.includes(f))) continue;
    // jak w kuponach: historia obu drużyn (co najmniej 5 z ostatnich 10 meczów każdej), inaczej „2/2” udaje dowód
    if (!maHistorie(t.pokrycia)) continue;
    const w = widokModelu(t, model);
    if (!w) continue;
    if (!best || w.pewnosc > best.p + 1e-12 || (Math.abs(w.pewnosc - best.p) <= 1e-12 && t.kurs > best.t.kurs)) best = { t, p: w.pewnosc };
  }
  if (!best || best.p < PROG_INSIGHTU - 1e-9) return null;
  const o = best.t.pokrycia_okna;
  const pokrycie: [number, number] | null = o && (o[1] ?? 0) > 0 ? [o[0]!, o[1]!] : null;
  return { typ: best.t, nazwa: etykieta(best.t, ind.rynki, m), pewnosc: best.p, pokrycie, kurs: best.t.kurs };
}

export type FiltrMeczow = 'wszystko' | 'pokrycie' | 'betbuilder';

export interface WierszMeczu {
  m: MeczNaglowek;
  insight: Insight | null;
  /** Mecz ma zdarzenia z listy BetBuildera (pole `laczony`); false także wtedy, gdy listy nie udało się pobrać. */
  betbuilder: boolean;
  /** Liczba pozostałych zdarzeń z wyliczoną pewnością („+N”). */
  wiecej: number;
  dzien: string;
}

/** Zdarzenia indeksu pogrupowane po meczu (jeden przebieg po liście). */
export function typyMeczow(ind: Pick<Indeks, 'typy'>): Map<string, TypWIndeksie[]> {
  const out = new Map<string, TypWIndeksie[]>();
  for (const t of ind.typy) {
    const l = out.get(t.mecz);
    if (l) l.push(t);
    else out.set(t.mecz, [t]);
  }
  return out;
}

/** Wiersze listy: tylko mecze, które się jeszcze nie zaczęły, w kolejności startu. */
export function wierszeMeczow(ind: Indeks, model: Model, teraz: Date = new Date(), poMeczu = typyMeczow(ind)): WierszMeczu[] {
  const t0 = teraz.getTime();
  return ind.mecze
    .filter((m) => Date.parse(m.start_utc) > t0)
    .map((m) => {
      const typy = poMeczu.get(m.id) ?? [];
      const pokazane = m.kursy_1x2.filter((k) => k != null).length;
      return {
        m,
        insight: najlepszeZdarzenie(typy, ind, m, model),
        betbuilder: typy.some((t) => t.laczony),
        wiecej: Math.max(0, (m.typow ?? typy.length) - pokazane),
        dzien: dzienPL(m.start_utc),
      };
    })
    .sort((a, b) => a.m.start_utc.localeCompare(b.m.start_utc) || a.m.gospodarz.localeCompare(b.m.gospodarz, 'pl'));
}

/**
 * Wiersze po filtrach paska (te same co na Pokryciach). Mecz zostaje, gdy ma co najmniej jedno zdarzenie spełniające
 * filtry i szukajkę; przy filtrach domyślnych zostają też mecze bez zdarzeń (przy wpisie w szukajce: gdy pasuje drużyna
 * albo liga). „Najlepsze pokrycie” wybierane jest tą samą regułą, ale tylko ze zdarzeń, które przeszły filtry.
 * `bezLig`: widok jednej ligi (#/liga/<id>), filtr lig nie działa.
 */
export function filtrujMecze(
  ind: Indeks,
  wiersze: WierszMeczu[],
  f: Filtry,
  model: Model,
  { szukaj = '', teraz = new Date(), poMeczu = typyMeczow(ind), bezLig = false }: { szukaj?: string; teraz?: Date; poMeczu?: Map<string, TypWIndeksie[]>; bezLig?: boolean } = {},
): WierszMeczu[] {
  const slowa = slowaSzukania(szukaj);
  const ligi = new Set(bezLig ? [] : f.ligi);
  const zawezone = zawezaZdarzenia(f);
  const minKurs = minKursFiltra(f);
  const out: WierszMeczu[] = [];
  for (const w of wiersze) {
    const m = w.m;
    if (!meczWOknie(m, f.okno, teraz) || (ligi.size && !ligi.has(m.liga))) continue;
    const typy = (poMeczu.get(m.id) ?? []).filter((t) => zdarzeniePrzezFiltr(t, m, f, { rynki: ind.rynki, ligi: ind.ligi, model, slowa }));
    if (!typy.length && (zawezone || !pasujeDoSzukania(slowa, m.gospodarz, m.gosc, nazwaLigi(ind.ligi, m.liga)))) continue;
    out.push({ ...w, insight: najlepszeZdarzenie(typy, ind, m, model, minKurs) });
  }
  return out;
}

export const maPokrycie = (w: WierszMeczu): boolean => !!w.insight?.pokrycie && w.insight.pokrycie[0] / w.insight.pokrycie[1] >= PROG_POKRYCIA - 1e-9;

export function pasujeFiltr(w: WierszMeczu, f: FiltrMeczow): boolean {
  if (f === 'pokrycie') return maPokrycie(w);
  if (f === 'betbuilder') return w.betbuilder;
  return true;
}

// ---------------------------------------------------------------- ligi i kraje

/** Kolejność krajów w menu: najpierw Polska i najpopularniejsze ligi, potem alfabetycznie. */
const KRAJE_NAJPIERW = ['Polska', 'Anglia', 'Hiszpania', 'Niemcy', 'Włochy', 'Francja'];
const alfabet = new Intl.Collator('pl', { sensitivity: 'base', numeric: true });

/** „Polska – Ekstraklasa” → { kraj: 'Polska', liga: 'Ekstraklasa' }; nazwa bez kraju (puchary) → kraj „Inne”. */
export function krajILiga(nazwa: string): { kraj: string; liga: string } {
  const i = nazwa.indexOf(' – ');
  return i > 0 ? { kraj: nazwa.slice(0, i), liga: nazwa.slice(i + 3) } : { kraj: 'Inne', liga: nazwa };
}

export interface LigaMenu {
  id: string;
  nazwa: string;
  pelna: string;
  n: number;
}
export interface KrajMenu {
  kraj: string;
  ligi: LigaMenu[];
}

/** Menu lig: kraje z ligami, które mają nadchodzące mecze (liczba meczów przy lidze). */
export function menuLig(ind: Pick<Indeks, 'ligi'>, w: WierszMeczu[]): KrajMenu[] {
  const ile = new Map<string, number>();
  for (const x of w) ile.set(x.m.liga, (ile.get(x.m.liga) ?? 0) + 1);
  const kraje = new Map<string, LigaMenu[]>();
  for (const [id, n] of ile) {
    const pelna = nazwaLigi(ind.ligi, id);
    const { kraj, liga } = krajILiga(pelna);
    const l = kraje.get(kraj) ?? [];
    l.push({ id, nazwa: liga, pelna, n });
    kraje.set(kraj, l);
  }
  const poz = (k: string) => {
    const i = KRAJE_NAJPIERW.indexOf(k);
    return i < 0 ? (k === 'Inne' ? 999 : 100) : i;
  };
  return [...kraje]
    .sort((a, b) => poz(a[0]) - poz(b[0]) || alfabet.compare(a[0], b[0]))
    .map(([kraj, ligi]) => ({ kraj, ligi: ligi.sort((a, b) => alfabet.compare(a.id, b.id)) }));
}

/** Grupy listy po lidze w kolejności menu lig (kraje), wewnątrz po starcie. */
export function grupujPoLidze(w: WierszMeczu[], menu: KrajMenu[]): { liga: LigaMenu; kraj: string; mecze: WierszMeczu[] }[] {
  const out: { liga: LigaMenu; kraj: string; mecze: WierszMeczu[] }[] = [];
  for (const k of menu)
    for (const l of k.ligi) {
      const mecze = w.filter((x) => x.m.liga === l.id);
      if (mecze.length) out.push({ liga: l, kraj: k.kraj, mecze });
    }
  return out;
}

// ---------------------------------------------------------------- wyszukiwarka meczów

/** Mecze pasujące do wpisu (drużyny i liga, bez wielkości liter i polskich znaków), najbliższe pierwsze. */
export function szukajMeczow(ind: Pick<Indeks, 'mecze' | 'ligi'>, wpis: string, teraz: Date = new Date(), ile = 8): MeczNaglowek[] {
  const slowa = slowaSzukania(wpis);
  if (!slowa.length) return [];
  const t0 = teraz.getTime();
  return ind.mecze
    .filter((m) => Date.parse(m.start_utc) > t0 && pasujeDoSzukania(slowa, m.gospodarz, m.gosc, nazwaLigi(ind.ligi, m.liga)))
    .sort((a, b) => a.start_utc.localeCompare(b.start_utc))
    .slice(0, ile);
}

// ---------------------------------------------------------------- terminarz (widok „Godziny”)

/**
 * Terminarz: mecze w jednej liście chronologicznej pogrupowanej po dniach (Polska), rosnąco albo malejąco po dacie
 * i godzinie startu; przy tej samej godzinie alfabetycznie po gospodarzu (w obu kierunkach, żeby lista była stabilna).
 */
export function terminarz(w: WierszMeczu[], kierunek: 'rosnaco' | 'malejaco' = 'rosnaco'): { dzien: string; mecze: WierszMeczu[] }[] {
  const zn = kierunek === 'malejaco' ? -1 : 1;
  const posortowane = [...w].sort((a, b) => zn * a.m.start_utc.localeCompare(b.m.start_utc) || a.m.gospodarz.localeCompare(b.m.gospodarz, 'pl'));
  const out: { dzien: string; mecze: WierszMeczu[] }[] = [];
  for (const x of posortowane) {
    const ost = out[out.length - 1];
    if (ost && ost.dzien === x.dzien) ost.mecze.push(x);
    else out.push({ dzien: x.dzien, mecze: [x] });
  }
  return out;
}
