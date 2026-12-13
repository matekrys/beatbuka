// Stan aplikacji na sygnałach Preacta: trasa, dane, sesja, ustawienia (pamiętane w przeglądarce).
import { signal, effect, computed } from '@preact/signals';
import { bramka, type StanBramki, type Uzytkownik } from './bramka';
import { wczytajIndeks, wczytajKupony, wczytajMecz, wczytajSwiezosc, wyczyscMecze } from './dane';
import { pokaz } from './komunikat';
import { bezWygaslych, czytajKupon, przelaczPozycje, przeszkodaBB, sprzecznaWSymulacji, usunPozycje, zapiszKupon, type PozycjaKuponu, type Symulacja, type ZapisKuponu } from './logika/kupon';
import { T } from './teksty';
import type { Rozklad } from '../../symulator/symulator.ts';
import { FILTRY_KUPONOW, naprawFiltryKuponow, zWersji3, type FiltryKuponow } from './kupony/filtr';
import { FILTRY_DOMYSLNE, type Filtry } from './logika/filtry';
import type { Indeks, PlikKuponow } from './typy';

// ---------------------------------------------------------------- pamięć przeglądarki

/**
 * Wersja testowa (/beatbuka/test/) leży w tej samej domenie co główna, więc ma tę samą pamięć przeglądarki.
 * Własny przedrostek kluczy: filtry i wybory z wersji testowej nie przechodzą do głównej i odwrotnie.
 */
const P = import.meta.env.VITE_WERSJA_TESTOWA === '1' ? 'bb.test.' : 'bb.';

function czytaj<T>(klucz: string, dom: T, napraw?: (x: unknown) => T): T {
  try {
    const s = localStorage.getItem(klucz);
    if (!s) return dom;
    return napraw ? napraw(JSON.parse(s)) : { ...dom, ...JSON.parse(s) };
  } catch {
    return dom;
  }
}
function pamietaj<T>(klucz: string, s: { value: T }) {
  effect(() => {
    try {
      localStorage.setItem(klucz, JSON.stringify(s.value));
    } catch {
      /* prywatne okno */
    }
  });
}

export interface Ustawienia {
  podatek: 0.12 | 0;
  podatekHistoria: 'jak' | '12' | '0';
}
export const ustawienia = signal<Ustawienia>(czytaj(`${P}ustawienia`, { podatek: 0.12, podatekHistoria: 'jak' }));
pamietaj(`${P}ustawienia`, ustawienia);
// Wspólny pasek filtrów: Pokrycia, lista Meczów i ekran meczu, każdy z własnym wyborem. Bez zapisu w przeglądarce (decyzja autora
// 2026-12-12): wybór trwa do końca wizyty, a po otwarciu albo odświeżeniu strony wracają ustawienia domyślne.
export const filtry = signal<Filtry>({ ...FILTRY_DOMYSLNE });
export const filtryMeczow = signal<Filtry>({ ...FILTRY_DOMYSLNE });
export const filtryMeczu = signal<Filtry>({ ...FILTRY_DOMYSLNE });

export { FILTRY_KUPONOW, type FiltryKuponow };
// v4 (2026-12-11): cel kursu zamiast przedziału, pewność „Automatyczna”, min. kurs 1,15. Bez v4 czytamy v3 i przenosimy
// ręcznie ustawione wartości (zWersji3), a dawne domyślne (pewność 70%, min. kurs 1,20 lub 1,10) dostają nowe domyślne.
function czytajFiltryKuponow(): FiltryKuponow {
  try {
    if (localStorage.getItem(`${P}kupony.v4`)) return czytaj(`${P}kupony.v4`, FILTRY_KUPONOW, naprawFiltryKuponow);
    const v3 = localStorage.getItem(`${P}kupony.v3`);
    return v3 ? zWersji3(JSON.parse(v3)) : { ...FILTRY_KUPONOW };
  } catch {
    return { ...FILTRY_KUPONOW };
  }
}
export const filtryKuponow = signal<FiltryKuponow>(czytajFiltryKuponow());
/**
 * Wybrany model pewności: jeden wspólny stan ekranów Typy, Mecz i Kupony (klucz `kupony.model` zostaje, żeby
 * wcześniejszy wybór w Kuponach przeszedł na pozostałe ekrany). Domyślnie model zalecany (statystyczny). Pamiętany osobno: „Przywróć domyślne” go nie zmienia.
 */
export type ModelKuponow = 'stat' | 'pokrycia';
function czytajModel(): ModelKuponow {
  try {
    return localStorage.getItem(`${P}kupony.model`) === 'pokrycia' ? 'pokrycia' : 'stat';
  } catch {
    return 'stat';
  }
}
export const modelKuponow = signal<ModelKuponow>(czytajModel());
effect(() => {
  try {
    localStorage.setItem(`${P}kupony.model`, modelKuponow.value);
  } catch {
    /* prywatne okno */
  }
});
pamietaj(`${P}kupony.v4`, filtryKuponow);

// ---------------------------------------------------------------- ekran Mecze: widok listy

/** Widok listy meczów: „Ligi” (grupy lig) albo „Godziny” (terminarz chronologiczny) i kierunek sortowania po starcie. */
export interface WidokMeczow {
  widok: 'ligi' | 'godziny';
  kierunek: 'rosnaco' | 'malejaco';
}
const WIDOK_MECZOW: WidokMeczow = { widok: 'ligi', kierunek: 'rosnaco' };
export const widokMeczow = signal<WidokMeczow>(
  czytaj(`${P}mecze.widok`, WIDOK_MECZOW, (x) => {
    const o = (x ?? {}) as Partial<WidokMeczow>;
    return { widok: o.widok === 'godziny' ? 'godziny' : 'ligi', kierunek: o.kierunek === 'malejaco' ? 'malejaco' : 'rosnaco' };
  }),
);
pamietaj(`${P}mecze.widok`, widokMeczow);

// ---------------------------------------------------------------- trasa (hash)

export type Trasa =
  | { ekran: 'mecze'; liga?: string }
  | { ekran: 'typy' }
  | { ekran: 'mecz'; id: string; zakladka: 'typy' | 'forma' | 'statystyki' | 'h2h' }
  | { ekran: 'kupony' }
  | { ekran: 'historia' }
  | { ekran: 'admin'; zakladka: string; id?: string }
  | { ekran: 'brak' };

export function parsujTrase(hash: string): Trasa {
  const cz = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (cz[0] ?? '') {
    case '':
    case 'mecze':
      return { ekran: 'mecze' };
    case 'liga':
      return cz[1] ? { ekran: 'mecze', liga: decodeURIComponent(cz[1]) } : { ekran: 'mecze' };
    // „Pokrycia” to dzisiejszy ranking zdarzeń (ekran Typy); stary adres #/typy działa dalej.
    case 'pokrycia':
    case 'typy':
      return { ekran: 'typy' };
    case 'mecz': {
      const z = cz[2];
      if (!cz[1]) return { ekran: 'brak' };
      return { ekran: 'mecz', id: cz[1], zakladka: z === 'forma' || z === 'statystyki' || z === 'h2h' ? z : 'typy' };
    }
    case 'kupony':
      return { ekran: 'kupony' };
    case 'historia':
      return { ekran: 'historia' };
    case 'admin':
      return { ekran: 'admin', zakladka: cz[1] ?? 'osoby', ...(cz[1] === 'osoby' && cz[2] ? { id: decodeURIComponent(cz[2]) } : {}) };
    default:
      return { ekran: 'brak' };
  }
}
export const trasa = signal<Trasa>(parsujTrase(location.hash));
addEventListener('hashchange', () => {
  trasa.value = parsujTrase(location.hash);
});
export const idz = (h: string) => {
  location.hash = h;
};

// ---------------------------------------------------------------- motyw

/** Motyw strony: ciemny domyślny, jasny pełnoprawny (tokeny [data-theme="light"]). Pamiętany w przeglądarce. */
export type Motyw = 'ciemny' | 'jasny';
export const KLUCZ_MOTYWU = `${P}motyw`;
function czytajMotyw(): Motyw {
  try {
    return JSON.parse(localStorage.getItem(KLUCZ_MOTYWU) ?? 'null') === 'jasny' ? 'jasny' : 'ciemny';
  } catch {
    return 'ciemny';
  }
}
export const motyw = signal<Motyw>(czytajMotyw());
pamietaj(KLUCZ_MOTYWU, motyw);
effect(() => {
  if (typeof document === 'undefined') return;
  const jasny = motyw.value === 'jasny';
  document.documentElement.dataset.theme = jasny ? 'light' : 'dark';
  // kolor paska przeglądarki na telefonie = --bg motywu
  const tlo = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (tlo) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tlo);
});

// ---------------------------------------------------------------- wirtualny kupon (BetSlip)

/**
 * Kupon składany przyciskiem „Dodaj do kuponu” (ekrany Mecze, Pokrycia, Mecz). Pamiętany w przeglądarce
 * (`bb.kupon.v1`, w wersji testowej `bb.test.kupon.v1`); mecze, które się zaczęły, wypadają przy odczycie i co minutę.
 * Logika (sprzeczności, pewność kuponu, wygrana): logika/kupon.ts.
 */
const KLUCZ_KUPONU = `${P}kupon.v1`;
const magazyn = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};
export const kupon = signal<ZapisKuponu>(czytajKupon(magazyn(), KLUCZ_KUPONU));
effect(() => zapiszKupon(magazyn(), KLUCZ_KUPONU, kupon.value));
export const pozycjeKuponu = computed(() => kupon.value.pozycje);
export const wKuponie = computed(() => new Set(kupon.value.pozycje.map((p) => p.klucz)));

/** Rozkłady symulatora meczów z kuponu (mecz/<id>.json, pole `symulator`): BetBuilder i sprzeczności. */
export const symulacjeKuponu = signal<Record<string, Record<string, Rozklad> | null>>({});
async function rozkladyMeczu(id: string): Promise<Record<string, Rozklad> | null> {
  if (id in symulacjeKuponu.value) return symulacjeKuponu.value[id] ?? null;
  try {
    const d = await wczytajMecz(id);
    const r = (d.symulator && typeof d.symulator === 'object' ? d.symulator : null) as Record<string, Rozklad> | null;
    symulacjeKuponu.value = { ...symulacjeKuponu.value, [id]: r };
    return r;
  } catch {
    return null;
  }
}
/** Wczytuje rozkłady meczów, które mają na kuponie co najmniej 2 zdarzenia (BetBuilder). */
export function wczytajSymulacjeKuponu(): void {
  const ile = new Map<string, number>();
  for (const p of kupon.value.pozycje) ile.set(p.mecz, (ile.get(p.mecz) ?? 0) + 1);
  for (const [id, n] of ile) if (n > 1 && !(id in symulacjeKuponu.value)) void rozkladyMeczu(id);
}
export const symulacjaKuponu = computed<Symulacja>(() => ({
  wspolne: daneIndeksu.value?.symulator ?? null,
  mecze: symulacjeKuponu.value,
}));

/**
 * Klik w „Dodaj do kuponu”: dodaje albo usuwa. Sprzeczne zdarzenie (ta sama rodzina rynku w meczu, a po wczytaniu
 * rozkładów meczu także wykluczające się w symulacji) nie wchodzi, a komunikat mówi, z czym się kłóci.
 */
export async function przelaczWKuponie(p: PozycjaKuponu | null): Promise<void> {
  if (!p) return;
  const r = przelaczPozycje(kupon.value.pozycje, p);
  if (r.sprzeczna) return pokaz(T.kupon.sprzeczne(r.sprzeczna.nazwa));
  if (r.pelny) return pokaz(T.kupon.pelny);
  kupon.value = { ...kupon.value, pozycje: r.lista };
  if (!r.dodano) return pokaz(T.kupon.usunieto(p.nazwa), 2500);
  const zMeczu = r.lista.filter((x) => x.mecz === p.mecz && x.klucz !== p.klucz);
  if (!zMeczu.length) return pokaz(T.kupon.dodano(p.nazwa), 2500);
  const rozklady = await rozkladyMeczu(p.mecz);
  if (rozklady && sprzecznaWSymulacji(zMeczu, p, { ...symulacjaKuponu.value, mecze: { ...symulacjeKuponu.value, [p.mecz]: rozklady } })) {
    kupon.value = { ...kupon.value, pozycje: usunPozycje(kupon.value.pozycje, p.klucz) };
    return pokaz(T.kupon.sprzeczne(zMeczu.map((x) => x.nazwa).join(', ')));
  }
  const przeszkoda = przeszkodaBB([...zMeczu, p]);
  if (przeszkoda?.powod === 'spoza') return pokaz(T.kupon.dodanoNiePolaczy(p.nazwa, przeszkoda.pozycje.map((x) => x.nazwa)), 6000);
  pokaz(T.kupon.dodano(p.nazwa), 2500);
}
export const usunZKuponu = (klucz: string) => (kupon.value = { ...kupon.value, pozycje: usunPozycje(kupon.value.pozycje, klucz) });
export const wyczyscKupon = () => (kupon.value = { ...kupon.value, pozycje: [] });
export const ustawStawke = (stawka: string) => (kupon.value = { ...kupon.value, stawka });
/** Mecze, które się zaczęły, wypadają z kuponu (wywoływane co minutę z układu strony). */
export function usunWygasle(teraz: Date = new Date()): void {
  const l = bezWygaslych(kupon.value.pozycje, teraz);
  if (l.length !== kupon.value.pozycje.length) kupon.value = { ...kupon.value, pozycje: l };
}

// ---------------------------------------------------------------- dane

export type Wczytanie<T> = { stan: 'ladowanie' } | { stan: 'ok'; dane: T } | { stan: 'blad'; blad: string };
export const indeks = signal<Wczytanie<Indeks>>({ stan: 'ladowanie' });

export async function zaladujIndeks(swiezo = false): Promise<void> {
  if (indeks.value.stan !== 'ok') indeks.value = { stan: 'ladowanie' };
  try {
    const dane = await wczytajIndeks(swiezo);
    if (swiezo) {
      wyczyscMecze();
      void wczytajSwiezosc(true);
      if (kupony.value.stan !== 'ladowanie') void zaladujKupony(true);
    }
    indeks.value = { stan: 'ok', dane };
  } catch (e) {
    if (indeks.value.stan !== 'ok') indeks.value = { stan: 'blad', blad: (e as Error).message };
    else throw e;
  }
}
export const kupony = signal<Wczytanie<PlikKuponow>>({ stan: 'ladowanie' });
let kuponyStart = false;
export async function zaladujKupony(swiezo = false): Promise<void> {
  if (kuponyStart && !swiezo && kupony.value.stan !== 'blad') return;
  kuponyStart = true;
  if (kupony.value.stan !== 'ok') kupony.value = { stan: 'ladowanie' };
  try {
    kupony.value = { stan: 'ok', dane: await wczytajKupony(swiezo) };
  } catch (e) {
    if (kupony.value.stan !== 'ok') kupony.value = { stan: 'blad', blad: (e as Error).message };
  }
}

export const daneIndeksu = computed(() => (indeks.value.stan === 'ok' ? indeks.value.dane : null));

// ---------------------------------------------------------------- sesja i bramka

export const uzytkownik = signal<Uzytkownik | null>(null);
export const stanBramki = signal<StanBramki | null>(null);
export const oknoLogowania = signal(false);

export async function odswiezSesje(): Promise<void> {
  uzytkownik.value = await bramka.ja();
}
export async function odswiezStanBramki(): Promise<void> {
  try {
    stanBramki.value = await bramka.stan();
  } catch {
    stanBramki.value = null;
  }
}
