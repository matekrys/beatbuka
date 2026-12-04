// Interfejs bramki (Cloudflare Worker, Etap 6). Strona zna tylko ten interfejs;
// implementacje: atrapa (w przeglądarce) i http (prawdziwy Worker).
import type { Podpowiedz, Progi } from '../logika/czyWarto';

export type Rola = 'uzytkownik' | 'admin';
export interface Limit {
  uzyte: number;
  limit: number | null; // null = bez limitu (admin)
}
export interface Uzytkownik {
  ksywka: string;
  rola: Rola;
  metoda: 'google' | 'kod';
  limity: { odswiez: Limit; zapis: Limit };
}

export type WynikLogowania =
  | { status: 'ok'; uzytkownik: Uzytkownik }
  | { status: 'prosba'; komunikat: string } // nieznany adres → kolejka „prosi o dostęp”
  | { status: 'blad'; komunikat: string };

export interface StanBramki {
  ostatnie: { czas_utc: string; kto: string | null } | null;
  dane_utc: string;
  w_toku: boolean;
  podpowiedz: Podpowiedz;
}

export interface WynikOdswiezenia {
  uruchomiono: boolean;
  zuzytoLimit: boolean;
  komunikat: string;
}

export type StatusKuponu = 'otwarty' | 'wygrany' | 'przegrany' | 'zwrot' | 'reczny';
export interface ZdarzenieKuponu {
  mecz: string;
  nazwa: string;
  kurs: number;
  pewnosc: number;
  status: StatusKuponu;
  start?: string;
  betbuilder?: boolean;
}
export interface KuponZapisany {
  id: string;
  utworzono: string;
  kto: string;
  przedzial: string;
  kurs: number;
  stawka: number;
  podatek: number;
  zagrany: boolean;
  status: StatusKuponu;
  wyplata: number | null;
  zdarzenia: ZdarzenieKuponu[];
  /** Iloczyn kursów zdarzeń (bramka zapisuje go obok kursu wpisanego przez użytkownika). */
  kursWyliczony?: number | null;
  /** Poprawki możliwe do startu pierwszego meczu (tylko właściciel). */
  edytowalny?: boolean;
}

/** Zdarzenie do zapisu (POST /kupony), format z kupony/kupony.ts: zdarzeniaDoBramki. */
export interface ZdarzenieDoZapisu {
  mecz_id: string;
  mecz: string;
  liga: string;
  start_utc: string;
  rynek: string;
  typ: string;
  linia: number | null;
  kategoria: string;
  kurs: number;
  pewnosc: number;
  betbuilder: boolean;
}
export interface NowyKupon {
  kurs: number;
  stawka_j: number;
  podatek: 12 | 0;
  zagrany: boolean;
  przedzial: string;
  zdarzenia: ZdarzenieDoZapisu[];
}
export interface PoprawkaKuponu {
  kurs?: number;
  stawka_j?: number;
  podatek?: 12 | 0;
  zagrany?: boolean;
}

export type ZakresHistorii = 'moje' | 'apka' | 'wszyscy';
export type TrybPodatku = 'jak' | '12' | '0';
export type FiltrZagrane = 'zagrane' | 'zapisane' | 'wszystkie';

export interface Statystyki {
  kupony: number;
  rozliczone: number;
  wygrane: number;
  zdarzenia: { trafione: number; rozliczone: number };
  stawki: number;
  bilans: number;
  roi: number;
  serie: { wygranych: number; przegranych: number };
  bilansWCzasie: { dzien: string; bilans: number }[];
  przedzialy: { nazwa: string; kupony: number; skutecznosc: number; bilans: number; roi: number }[];
  rynki: { nazwa: string; zdarzenia: number; skutecznosc: number }[];
  kalibracja: { pewnosc: number; skutecznosc: number; n: number }[];
}

export interface Osoba {
  id: string;
  ksywka: string;
  email: string;
  rola: Rola;
  metoda: 'google' | 'kod';
  aktywna: boolean;
  limity: { odswiez: number; zapis: number };
  ostatnio: string | null;
  kupony: number;
  bilans: number;
}
export interface Prosba {
  id: string;
  email: string;
  kiedy: string;
}
export interface UstawieniaBramki {
  limitOdswiez: number;
  limitZapis: number;
  progi: Progi;
}
export interface ZuzycieApi {
  zrodlo: string;
  dzis: number;
  limitDzien: number | null;
  miesiac: number;
  limitMiesiac: number | null;
}
export interface DoRecznego {
  klucz: string;
  mecz: string;
  zdarzenie: string;
  kupony: number;
  powod: string;
}
export interface Zlecenie {
  id: string;
  nazwa: string;
  przedzial: string;
  okno: string;
  kiedy: string;
  aktywne: boolean;
  kupony: number;
  bilans: number;
}
export interface WpisDziennika {
  czas: string;
  kto: string;
  akcja: 'logowanie' | 'odswiezenie' | 'zapis' | 'admin';
  opis: string;
}

export interface Bramka {
  readonly rodzaj: 'atrapa' | 'http';
  ja(): Promise<Uzytkownik | null>;
  /** Prawdziwa bramka: wysyła credential z przycisku Google do /auth/google. Atrapa loguje bez credentialu. */
  zalogujGoogle(credential?: string): Promise<WynikLogowania>;
  /**
   * Tylko prawdziwa bramka: rysuje oficjalny przycisk Google Identity Services w kontenerze.
   * Po kliknięciu i wyborze konta wywołuje `credential`. Rzuca Error z komunikatem (brak konfiguracji, skrypt Google się nie wczytał).
   */
  przyciskGoogle?(kontener: HTMLElement, szerokosc: number, credential: (c: string) => void): Promise<void>;
  zalogujKodem(kod: string): Promise<WynikLogowania>;
  wyloguj(): Promise<void>;
  stan(): Promise<StanBramki>;
  odswiez(): Promise<WynikOdswiezenia>;
  kupony(zakres: ZakresHistorii): Promise<KuponZapisany[]>;
  zapiszKupon(k: NowyKupon): Promise<KuponZapisany>;
  poprawKupon(id: string, z: PoprawkaKuponu): Promise<KuponZapisany>;
  statystyki(zakres: ZakresHistorii, podatek: TrybPodatku, filtr: FiltrZagrane): Promise<Statystyki>;
  admin: {
    osoby(): Promise<Osoba[]>;
    prosby(): Promise<Prosba[]>;
    ustawienia(): Promise<UstawieniaBramki>;
    zuzycieApi(): Promise<ZuzycieApi[]>;
    reczne(): Promise<DoRecznego[]>;
    zlecenia(): Promise<Zlecenie[]>;
    dziennik(): Promise<WpisDziennika[]>;
  };
}

export class BladBramki extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}
