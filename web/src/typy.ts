// Kształt plików z web/public/dane/ (skrypt scripts/przygotuj-dane.mjs).
// Typy modelu (Etap 3) trafiają do tych samych pól; kontrakt: docs/kontrakty/typy.md.
import type { Rynek } from './logika/format';

export type Para = [number, number];
export type Pokrycie = [number, number] | null;

export interface Pokrycia {
  g: Pokrycie;
  a: Pokrycie;
  g_dom: Pokrycie;
  a_wyj: Pokrycie;
  h2h: Pokrycie;
  srednia: number | null;
}

export interface Typ {
  rynek: number;
  wybor: string;
  linia: number | null;
  kurs: number;
  laczony: boolean;
  pewnosc: number | null;
  ostrzezenie?: string;
  pokrycia: Pokrycia | null;
}
export interface TypWIndeksie extends Typ {
  mecz: string;
}

export interface MeczNaglowek {
  id: string;
  liga: string;
  start_utc: string;
  gospodarz: string;
  gosc: string;
  kursy_1x2: [number | null, number | null, number | null];
  pinnacle: boolean;
  historia: { g: number; a: number; h2h: number };
  staty_ligi: string;
  typow?: number;
}

export interface Indeks {
  format: number;
  wygenerowano: string;
  dane_utc: string;
  migawka_dzien: string | null;
  zrodlo_typow: 'model' | 'rynek';
  ligi: Record<string, string>;
  rynki: Record<string, Rynek>;
  mecze: MeczNaglowek[];
  typy: TypWIndeksie[];
  bledy: string[];
}

export interface WierszFormy {
  data: string;
  liga: string;
  dom: boolean;
  rywal: string;
  wynik: 'W' | 'R' | 'P';
  gole: Para;
  gole_1p: Para | null;
  staty: Record<string, Para>;
}
export interface SredniaDruzyny {
  za: number;
  przeciw: number;
  n: number;
}
export interface MeczH2H {
  data: string;
  liga: string;
  gospodarz: string;
  gosc: string;
  gole: Para;
  gole_1p: Para | null;
  staty: Record<string, Para>;
  nasz_gospodarz_u_siebie: boolean;
}
export interface PlikMeczu {
  format: number;
  mecz: MeczNaglowek;
  typy: Typ[];
  forma: { g: WierszFormy[]; a: WierszFormy[] };
  srednie: {
    g: Record<string, SredniaDruzyny>;
    a: Record<string, SredniaDruzyny>;
    liga: Record<string, { druzyna: number; n: number }>;
  };
  h2h: MeczH2H[];
  rynki: Record<string, Rynek>;
}

export interface Swiezosc {
  format: number;
  dane_utc: string;
  migawka_dzien: string | null;
  mecze: { id: string; nazwa: string; start_utc: string; sklady: boolean }[];
}
