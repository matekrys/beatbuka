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
  /** Klucz rozliczenia (mecz|rynek|typ|linia): po nim admin rozlicza zdarzenie ręcznie. */
  klucz?: string;
  /** Kto rozliczył: automat albo admin (ręczne ma pierwszeństwo); null = otwarte. */
  rozliczyl?: 'automat' | 'admin' | null;
  uwagi?: string | null;
}

/** Model pewności kombinacji kuponu apki. */
export type ModelKombinacji = 'stat' | 'pokrycia';
/** Wariant BetBuildera kombinacji kuponu apki (od 2026-12-11): rodzaj kuponu Dowolny / Tylko BetBuilder / Bez BetBuildera. */
export type WariantBb = 'dowolny' | 'tylko' | 'bez';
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
  /** Kombinacja kuponu apki (przedział jest wyżej): model i próg pewności; szansa zapowiedziana przez algorytm. */
  model?: ModelKombinacji | null;
  prog?: number | null;
  szansa?: number | null;
  /** Od 2026-12-11: wariant BetBuildera i miejsce (0 najlepszy, 1–2 alternatywy); null w starszych kuponach. */
  wariantBb?: WariantBb | null;
  miejsce?: number | null;
  /** Ręczny wynik całego kuponu ustawiony przez admina (ma pierwszeństwo przed zdarzeniami) i uwagi. */
  statusReczny?: 'wygrany' | 'przegrany' | 'zwrot' | null;
  uwagi?: string | null;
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

export type ZakresHistorii = 'moje' | 'apka' | 'wszyscy' | `osoba:${string}`;
/** Filtr kombinacji kuponów apki (Historia, zakres „Kupony aplikacji”); puste pole = wszystkie. */
export interface FiltrKombinacji {
  przedzial?: string | null;
  model?: ModelKombinacji | null;
  prog?: number | null;
  wariant?: WariantBb | null;
  /** 0 = najlepszy kupon, 1–2 = alternatywy; puste = wszystkie. */
  miejsce?: number | null;
}
/** Wiersz zestawienia kombinacji kuponów apki (cel kursu × model × próg pewności × wariant BetBuildera). */
export interface WierszKombinacji {
  przedzial: string;
  model: ModelKombinacji;
  prog: number;
  /** null: kombinacja sprzed 2026-12-11 (rodzaj Dowolny, sam najlepszy kupon). */
  wariant: WariantBb | null;
  kupony: number;
  rozliczone: number;
  wygrane: number;
  przegrane: number;
  otwarte: number;
  /** Dni, w których kombinacja nie dała kuponu. */
  braki: number;
  skutecznosc: number | null;
  bilans: number;
  roi: number | null;
  sredniKurs: number | null;
  szansaZapowiedziana: number | null;
  szansaFaktyczna: number | null;
}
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
  /** Zakres apki: ile kombinacji dnia nie dało kuponu („brak kuponu”). */
  braki?: number;
}

export interface Osoba {
  id: string;
  ksywka: string;
  /** Widzi tylko admin (odpowiedzi /admin/*); nigdy w logach ani raportach. */
  email: string;
  rola: Rola;
  metoda: 'google' | 'kod';
  aktywna: boolean;
  limity: { odswiez: number; zapis: number };
  /** Data dołączenia (utworzenia konta). */
  dolaczyl: string | null;
  ostatnio: string | null;
  kupony: number;
  /** Bilans i skuteczność zagranych kuponów (podatek jak zagrane). */
  bilans: number;
  skutecznosc: number | null;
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
  /** Start meczu (ISO UTC). */
  start?: string;
  /** reczne = oznaczone przez automat, zalegle = automat nie rozliczył w 72 h. */
  stan?: 'reczne' | 'zalegle';
}
export type WynikZdarzeniaAdmin = 'wygrane' | 'przegrane' | 'zwrot' | 'automat';
export type WynikKuponuAdmin = 'wygrany' | 'przegrany' | 'zwrot' | 'automat';
/** Wpis dziennika ręcznych rozliczeń: kto, kiedy, z czego na co. */
export interface WpisRozliczenia {
  czas: string;
  kto: string;
  obiekt: 'zdarzenie' | 'kupon';
  opis: string;
  z: string;
  na: string;
  uwagi: string | null;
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
  akcja: 'logowanie' | 'odswiezenie' | 'zapis' | 'konto' | 'admin';
  opis: string;
}

/** Zestaw zdarzeń z jednego meczu (BetBuilder), zdarzenia jako `rynek|wybór|linia` (kluczZdarzenia w kupony/). */
export interface ZestawBB {
  mecz: string;
  zdarzenia: string[];
}
/** Sprawdzony łączny kurs zestawu; „nieznany” = nie udało się sprawdzić (zostaje kurs orientacyjny). */
export type KursZestawu = { stan: 'dostepny'; kurs: number } | { stan: 'niedostepny' } | { stan: 'nieznany' };
/** Najwięcej zestawów w jednym zapytaniu (limit bramki, gateway/src/laczne.ts). */
export const MAKS_ZESTAWOW = 15;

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
  /** Zapas dla admina (PowerShell, gateway/README.md); okno logowania nie ma pola kodu. */
  zalogujKodem(kod: string): Promise<WynikLogowania>;
  /** Zmiana własnej ksywki (zapis). */
  zmienKsywke(ksywka: string): Promise<Uzytkownik>;
  wyloguj(): Promise<void>;
  stan(): Promise<StanBramki>;
  odswiez(): Promise<WynikOdswiezenia>;
  /** Prawdziwe łączne kursy BetBuildera (odczyt, bez logowania): wyniki w kolejności zestawów. */
  laczneKursy(zestawy: ZestawBB[]): Promise<KursZestawu[]>;
  kupony(zakres: ZakresHistorii, kombinacja?: FiltrKombinacji): Promise<KuponZapisany[]>;
  zapiszKupon(k: NowyKupon): Promise<KuponZapisany>;
  poprawKupon(id: string, z: PoprawkaKuponu): Promise<KuponZapisany>;
  statystyki(zakres: ZakresHistorii, podatek: TrybPodatku, filtr: FiltrZagrane, kombinacja?: FiltrKombinacji): Promise<Statystyki>;
  /** Zestawienie 24 kombinacji kuponów apki. */
  kombinacje(podatek: TrybPodatku, miejsce?: number | null): Promise<WierszKombinacji[]>;
  admin: {
    osoby(): Promise<Osoba[]>;
    /** Blokada (true) albo odblokowanie konta (zapis). */
    zablokuj(id: string, blokada: boolean): Promise<void>;
    /** Ręczne rozliczenie albo poprawka wyniku automatu dla zdarzenia (we wszystkich kuponach z tym zdarzeniem; zapis). */
    rozliczZdarzenie(klucz: string, wynik: WynikZdarzeniaAdmin, uwagi: string): Promise<void>;
    /** Ręczny wynik całego kuponu (zapis); „automat” cofa. */
    rozliczKupon(id: string, wynik: WynikKuponuAdmin, uwagi: string): Promise<KuponZapisany>;
    rozliczenia(): Promise<WpisRozliczenia[]>;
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
