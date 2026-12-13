// Prawdziwe łączne kursy BetBuildera, wspólne dla gotowych kuponów i własnego kuponu. Pyta bramkę (bramka.laczneKursy),
// nigdy bukmachera: jego adres byłby widoczny w ruchu strony. Gdy sprawdzanie nie działa (bramka bez tej trasy, awaria,
// brak sieci), po pierwszym błędzie na kilka minut przestaje pytać i kupony od razu mają kurs orientacyjny.
import { signal } from '@preact/signals';
import type { KursGrupy, KursyGrup } from '../../../kupony/kupony.ts';
import type { GrupaBB } from '../../../kupony/sprawdzanie.ts';
import { bramka, MAKS_ZESTAWOW, type Bramka } from '../bramka';

/** Bramka trzyma kurs 10 min, więc na ekranie ma najwyżej ok. 15 min. */
export const WAZNOSC = 5 * 60_000;
export const PRZERWA = 5 * 60_000;
export const CZAS_ZAPYTANIA = 9_000;

/** Sprawdzone grupy (klucz: kluczGrupy). Nowa mapa przy każdej zmianie. */
export const kursyGrup = signal<KursyGrup>(new Map());
const wazneDo = new Map<string, number>();
const wToku = new Map<string, Promise<void>>();
let przerwaDo = 0;
let zrodlo: Pick<Bramka, 'laczneKursy'> = bramka;

/** Testy: podstawienie bramki i czysta pamięć. */
export function ustawZrodloDoTestow(b: Pick<Bramka, 'laczneKursy'>): void {
  zrodlo = b;
  przerwaDo = 0;
  wazneDo.clear();
  wToku.clear();
  kursyGrup.value = new Map();
}

const wazny = (klucz: string) => (wazneDo.get(klucz) ?? 0) > Date.now();

/** Kopia ważnych kursów (algorytm kuponów dopisuje do niej wyniki). */
export const znaneKursy = (): Map<string, KursGrupy> => new Map([...kursyGrup.value].filter(([k]) => wazny(k)));

const zLimitem = <T>(p: Promise<T>): Promise<T> => {
  let zegar: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, zle) => (zegar = setTimeout(() => zle(new Error('czas')), CZAS_ZAPYTANIA)))]).finally(() => clearTimeout(zegar));
};

async function zapytaj(paczka: GrupaBB[]): Promise<void> {
  const nowe = new Map<string, KursGrupy>();
  if (przerwaDo <= Date.now()) {
    try {
      const w = await zLimitem(zrodlo.laczneKursy(paczka.map(({ mecz, zdarzenia }) => ({ mecz, zdarzenia }))));
      paczka.forEach((g, i) => {
        const k = w[i];
        if (k?.stan === 'dostepny') nowe.set(g.klucz, { kurs: k.kurs });
        else if (k?.stan === 'niedostepny') nowe.set(g.klucz, { zablokowana: true });
      });
    } catch {
      przerwaDo = Date.now() + PRZERWA;
    }
  }
  // kurs po terminie, którego nie udało się odświeżyć, wypada: na ekranie wraca orientacyjny
  const mapa = new Map(kursyGrup.value);
  for (const g of paczka) {
    const k = nowe.get(g.klucz);
    if (k) {
      mapa.set(g.klucz, k);
      wazneDo.set(g.klucz, Date.now() + WAZNOSC);
    } else {
      mapa.delete(g.klucz);
      wazneDo.delete(g.klucz);
    }
  }
  if (nowe.size || mapa.size !== kursyGrup.value.size) kursyGrup.value = mapa;
}

/** Sprawdza grupy, których ważnego kursu nie znamy, i zwraca to, co wiadomo (bez błędów: nieudane po prostu brak). */
export async function sprawdzGrupy(grupy: GrupaBB[]): Promise<KursyGrup> {
  const brak = grupy.filter((g) => !wazny(g.klucz) && !wToku.has(g.klucz));
  for (let i = 0; i < brak.length; i += MAKS_ZESTAWOW) {
    const paczka = brak.slice(i, i + MAKS_ZESTAWOW);
    const p = zapytaj(paczka);
    for (const g of paczka) wToku.set(g.klucz, p);
    await p;
    for (const g of paczka) wToku.delete(g.klucz);
  }
  await Promise.all(grupy.map((g) => wToku.get(g.klucz)));
  const out = new Map<string, KursGrupy>();
  for (const g of grupy) {
    const k = kursyGrup.value.get(g.klucz);
    if (k && wazny(g.klucz)) out.set(g.klucz, k);
  }
  return out;
}
