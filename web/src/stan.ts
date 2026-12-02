// Stan aplikacji na sygnałach Preacta: trasa, dane, sesja, ustawienia (pamiętane w przeglądarce).
import { signal, effect, computed } from '@preact/signals';
import { bramka, type StanBramki, type Uzytkownik } from './bramka';
import { wczytajIndeks, wczytajKupony, wczytajSwiezosc, wyczyscMecze } from './dane';
import { FILTRY_DOMYSLNE, type Filtry, type Okno } from './logika/filtry';
import type { Grupa } from './logika/format';
import type { Indeks, PlikKuponow } from './typy';

// ---------------------------------------------------------------- pamięć przeglądarki

function czytaj<T>(klucz: string, dom: T): T {
  try {
    const s = localStorage.getItem(klucz);
    return s ? { ...dom, ...JSON.parse(s) } : dom;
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
export const ustawienia = signal<Ustawienia>(czytaj('bb.ustawienia', { podatek: 0.12, podatekHistoria: 'jak' }));
pamietaj('bb.ustawienia', ustawienia);
export const filtry = signal<Filtry>(czytaj('bb.filtry', FILTRY_DOMYSLNE));
pamietaj('bb.filtry', filtry);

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
  tylkoKontrola: boolean;
  betbuilder: boolean;
}
export const FILTRY_KUPONOW: FiltryKuponow = {
  przedzial: '2.5-3.5', wlasnyOd: 2, wlasnyDo: 2.5, okno: '72h', ligi: [], grupy: [], maksZdarzen: null, minPewnosc: 0,
  tylkoValue: false, tylkoKontrola: false, betbuilder: true,
};
export const filtryKuponow = signal<FiltryKuponow>(czytaj('bb.kupony', FILTRY_KUPONOW));
pamietaj('bb.kupony', filtryKuponow);

// ---------------------------------------------------------------- trasa (hash)

export type Trasa =
  | { ekran: 'typy' }
  | { ekran: 'mecz'; id: string; zakladka: 'typy' | 'forma' | 'statystyki' | 'h2h' }
  | { ekran: 'kupony' }
  | { ekran: 'historia' }
  | { ekran: 'admin'; zakladka: string }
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
      return { ekran: 'admin', zakladka: cz[1] ?? 'osoby' };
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
