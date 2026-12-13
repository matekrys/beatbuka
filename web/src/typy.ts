// Kształt plików z web/public/dane/ (scripts/przygotuj-dane.mjs), zgodny z kontraktem
// Etapu 3: docs/kontrakty/typy.md. Pola, których strona nie zna, są ignorowane.
import type { Korekta, WejscieK } from '../../kupony/kupony.ts';
import type { Rynek } from './logika/format';
import type { Wspolne } from '../../symulator/symulator.ts';

export type Para = [number, number];

export interface RynekOpis extends Rynek {
  nazwa?: string;
  grupa?: string;
}

export interface Typ {
  rynek: number;
  wybor: string;
  linia: number | null;
  kurs: number;
  laczony: boolean;
  pewnosc: number | null;
  uczciwy: number | null;
  value: number | null;
  value_12: number | null;
  p_model: number | null;
  p_rynek: number | null;
  zwrot: number;
  flagi: string[];
  /** [g5, n, g10, n, g_dom, n, a5, n, a10, n, a_wyj, n, h2h, n] */
  pokrycia: number[] | null;
  etykieta: string;
  opis: string;
  /** Model pokryć (wersja testowa): [traf, n] × (f5, f10, dw5, dw10, h2h, górna); null w starszych danych. */
  pokrycia_okna?: number[] | null;
  srednia_pokryc?: number | null;
  kurs_z_pokryc?: number | null;
  pewnosc_pokrycia?: number | null;
  value_pokrycia?: number | null;
  value_12_pokrycia?: number | null;
  /** Kurs do porównania z kursem z pokryć i jego źródło (w plikach strony „oferta”, patrz przygotuj-dane.mjs). */
  kurs_porownawczy?: number | null;
  zrodlo_kursu?: string | null;
  /** Część gospodarza w oknach dw10 i górna [traf, n, traf, n] (rozbicie na drużyny); null w starszych danych. */
  pokrycia_gosp?: number[] | null;
}
export interface TypWIndeksie extends Typ {
  mecz: string;
}

export interface DaneMeczu {
  statystyki: 'pelne' | 'tylko_gole' | 'brak' | string;
  rynek: boolean;
  mecze_g: number;
  mecze_a: number;
  uwagi: string[];
}

export interface ZrodloDruzyny {
  id: string;
  nazwa: string;
  mecze: number;
  mecze_ze_statystykami: number;
}
export interface DruzynaZrodla {
  w_historii: boolean;
  grupa: { id: string; nazwa: string };
  zrodla: ZrodloDruzyny[];
}
/** Skąd są statystyki drużyn i jak liczony jest mecz (kontrakt Etapu 3, pole `druzyny`). */
export interface Druzyny {
  g: DruzynaZrodla;
  a: DruzynaZrodla;
  liczony_jak: { id: string; nazwa: string } | null;
  korekta_sily_lig: boolean;
  opis: string;
}

export interface MeczNaglowek {
  id: string;
  liga: string;
  start_utc: string;
  gospodarz: string;
  gosc: string;
  kursy_1x2: [number | null, number | null, number | null];
  pewnosci_1x2: [number | null, number | null, number | null];
  dane: DaneMeczu | null;
  oczekiwane: Record<string, Para>;
  druzyny?: Druzyny | null;
  /** Lista BetBuildera meczu: true = znana (pole `laczony` zdarzeń mówi prawdę), false = mecz bez BetBuildera, null albo brak = nie wiadomo. */
  betbuilder?: boolean | null;
  /** Czy 1, X i 2 są na liście BetBuildera. */
  laczony_1x2?: [boolean, boolean, boolean];
  typow?: number;
}

export interface Indeks {
  format: number;
  wygenerowano: string;
  dane_utc: string;
  migawka_dzien: string | null;
  zrodlo_typow: 'model' | 'rynek';
  model: { wersja: string | null } | null;
  ligi: Record<string, { nazwa: string; statystyki: boolean }>;
  rynki: Record<string, RynekOpis>;
  /** Wspólne parametry symulatora betbuildera (kontrakt Etapu 3); null w starszych danych. */
  symulator?: Wspolne | null;
  mecze: MeczNaglowek[];
  typy: TypWIndeksie[];
  bledy: string[];
}

/** Mecz w formie (z perspektywy drużyny: [drużyna, rywal]). */
export interface WierszFormy {
  data: string;
  liga: string;
  dom: boolean;
  rywal: string;
  wynik: 'W' | 'R' | 'P';
  gole: Para;
  gole_1p: Para | null;
  [stat: string]: Para | null | string | boolean;
}
/** Mecz bezpośredni (pary [gospodarz, gość] tamtego meczu). */
export interface MeczH2H {
  data: string;
  liga: string;
  gospodarz: string;
  gosc: string;
  gole: Para;
  gole_1p: Para | null;
  [stat: string]: Para | null | string;
}
export interface StatystykaMeczu {
  g: { za: number | null; przeciw: number | null; za_dom?: number | null; przeciw_dom?: number | null; n: number; n_dom?: number } | null;
  a: { za: number | null; przeciw: number | null; za_wyj?: number | null; przeciw_wyj?: number | null; n: number; n_wyj?: number } | null;
  liga: { gospodarz: number; gosc: number; n: number } | null;
  model?: Para | null;
  rynek?: Para | null;
  koncowe?: Para | null;
}
export interface Szczegoly {
  historia: { g: string; a: string } | null;
  forma: { g: WierszFormy[]; a: WierszFormy[] } | null;
  h2h: MeczH2H[];
  statystyki: Record<string, StatystykaMeczu | null>;
}

export interface PlikMeczu {
  format: number;
  mecz: MeczNaglowek;
  typy: Typ[];
  rynki: Record<string, RynekOpis>;
  symulator: unknown;
  szczegoly: Szczegoly | null;
}

export interface Swiezosc {
  format: number;
  dane_utc: string;
  migawka_dzien: string | null;
  mecze: { id: string; nazwa: string; start_utc: string; sklady: boolean }[];
}

/** kupony.json (Etap 5): wejście algorytmu kuponów z kupony/kupony.ts. */
export interface PlikKuponow extends WejscieK {
  dane_utc: string | null;
  zrodlo_typow: 'model' | 'rynek';
  ligi?: Record<string, { nazwa: string; statystyki: boolean }>;
  /** Korekta szansy kuponu (kupony/korekta.json); null = bez korekty. */
  korekta?: Korekta | null;
}
