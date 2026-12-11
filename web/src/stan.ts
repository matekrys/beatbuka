// Stan aplikacji na sygnałach Preacta: trasa, dane, sesja, ustawienia (pamiętane w przeglądarce).
import { signal, effect, computed } from '@preact/signals';
import { bramka, type StanBramki, type Uzytkownik } from './bramka';
import { wczytajIndeks, wczytajKupony, wczytajSwiezosc, wyczyscMecze } from './dane';
import { FILTRY_KUPONOW, naprawFiltryKuponow, zWersji3, type FiltryKuponow } from './kupony/filtr';
import { FILTRY_DOMYSLNE, naprawFiltry, type Filtry } from './logika/filtry';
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
export const filtry = signal<Filtry>(czytaj(`${P}filtry`, FILTRY_DOMYSLNE, naprawFiltry));
pamietaj(`${P}filtry`, filtry);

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

// ---------------------------------------------------------------- trasa (hash)

export type Trasa =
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
