// Wirtualny kupon (wzorzec BetSlip): zdarzenia dodawane przyciskiem „Dodaj do kuponu” z ekranów Mecze, Pokrycia i Mecz.
// Czyste funkcje bez DOM (testy: kupon.test.ts). Stan i pamięć przeglądarki: stan.ts (kuponWirtualny).
//
// Łączna szansa liczy się jak w kuponach apki (kupony/kupony.ts): zdarzenia z różnych meczów = iloczyn pewności,
// kilka zdarzeń z jednego meczu (BetBuilder) = iloczyn poprawiony o zależność zmierzoną na wspólnej próbce symulatora
// meczu (Probki.wspolneTrafienia, ta sama próbka i to samo ziarno co w Kuponach). Kurs BetBuildera: sprawdzony łączny kurs
// (kupony/laczneKursy.ts), a dopóki go nie ma, orientacyjny.
// Model statystyczny: szansa × korekta kalibracyjna kuponu (kupony/korekta.json), jak na ekranie Kupony.
import { Probki, oknaGospodarza, rodzina, wspolczynnikKorekty, type Korekta, type KursyGrup, type RynekK, type WejscieK, type WierszK } from '../../../kupony/kupony.ts';
import { grupaBB, type GrupaBB } from '../../../kupony/sprawdzanie.ts';
import type { Rozklad, Wspolne } from '../../../symulator/symulator.ts';
import type { MeczNaglowek, RynekOpis, Typ } from '../typy';
import { etykieta } from './etykieta';
import { widokModelu, type Model } from './model';

/** Podatek od wygranej w Polsce (możliwa wygrana jak w apce: stawka × 0,88 × kurs łączny). */
export const PODATEK = 0.12;
/** Szybkie kwoty stawki (wzorzec BetSlip). */
export const SZYBKIE_KWOTY = [5, 10, 20, 50] as const;
export const STAWKA_MIN = 0.01;
export const STAWKA_MAKS = 1000;
/** Najwięcej pozycji na kuponie (jak MAKS_ZDARZEN w algorytmie kuponów). */
export const MAKS_POZYCJI = 20;
/** Poniżej tylu wspólnych trafień na 4096 losowań zdarzenia z jednego meczu uznajemy za wykluczające się (jak grupaMeczu). */
const MIN_RAZEM = 10;

export interface PozycjaKuponu {
  /** `${mecz}|${rynek}|${wybor}|${linia}` */
  klucz: string;
  mecz: string;
  rynek: number;
  wybor: string;
  linia: number | null;
  kurs: number;
  /** Nazwa zdarzenia („Rożne: powyżej 8,5”). */
  nazwa: string;
  gospodarz: string;
  gosc: string;
  liga: string;
  start_utc: string;
  /** Opis rynku: rodzina (sprzeczności), statystyka do symulacji, zakres („mecz”, „1p”, „2p”) w podpisie pozycji. */
  r: Pick<RynekK, 'stat' | 'zakres' | 'podmiot' | 'typ' | 'grupa'>;
  /** Pewność w obu modelach (0–1); null = model nie ma pewności dla zdarzenia. */
  pewnosc: { stat: number | null; pokrycia: number | null };
  /** Pokrycie Forma 5 obu drużyn: [trafienia, mecze] (np. 8/10); null bez historii. Od 2026-12-11 nie na ekranie. */
  pokrycie: [number, number] | null;
  /**
   * Okna pokryć (int[12], `pokrycia_okna`) i część gospodarza (int[10], oknaGospodarza) do rozwijanej pewności
   * (PewnoscZPokryciami, jak na kartach w Kuponach). Brak w kuponie zapisanym przez starszą stronę: sama pewność.
   */
  okna?: number[] | null;
  oknaGosp?: number[] | null;
  /**
   * Zdarzenie jest na liście BetBuildera meczu, więc da się je połączyć z innymi z tego meczu; null albo brak = nie
   * wiadomo (bukmacher nie podał listy albo kupon zapisała starsza strona).
   */
  laczony?: boolean | null;
}

export const kluczPozycji = (mecz: string, rynek: number, wybor: string, linia: number | null): string => `${mecz}|${rynek}|${wybor}|${linia ?? ''}`;

/** Pewność pozycji w wybranym modelu. */
export const pewnoscPozycji = (p: PozycjaKuponu, model: Model): number | null => (model === 'pokrycia' ? p.pewnosc.pokrycia : p.pewnosc.stat);

/**
 * Sprzeczność bez symulacji: dwa zdarzenia z jednego meczu z tej samej rodziny rynku (1 i 2, 1 i X2, powyżej i poniżej
 * tej samej linii, powyżej 2,5 i poniżej 1,5, BTTS tak i nie). Ta sama reguła wyklucza je w algorytmie kuponów (`rodzina`).
 * Zwraca pozycję, z którą nowa się kłóci, albo null.
 */
export function sprzecznaZ(lista: PozycjaKuponu[], nowa: PozycjaKuponu): PozycjaKuponu | null {
  const rn = rodzina(nowa.r as RynekK);
  return lista.find((p) => p.mecz === nowa.mecz && p.klucz !== nowa.klucz && rodzina(p.r as RynekK) === rn) ?? null;
}

export type WynikDodania = { lista: PozycjaKuponu[]; dodano: boolean; sprzeczna?: PozycjaKuponu; pelny?: boolean };

/** Klik w „Dodaj do kuponu”: dodaje albo (gdy już jest) usuwa. Sprzeczne zdarzenie i 21. pozycja nie wchodzą. */
export function przelaczPozycje(lista: PozycjaKuponu[], nowa: PozycjaKuponu): WynikDodania {
  if (lista.some((p) => p.klucz === nowa.klucz)) return { lista: lista.filter((p) => p.klucz !== nowa.klucz), dodano: false };
  const s = sprzecznaZ(lista, nowa);
  if (s) return { lista, dodano: false, sprzeczna: s };
  if (lista.length >= MAKS_POZYCJI) return { lista, dodano: false, pelny: true };
  return { lista: [...lista, nowa], dodano: true };
}

export const usunPozycje = (lista: PozycjaKuponu[], klucz: string): PozycjaKuponu[] => lista.filter((p) => p.klucz !== klucz);

/** Bez meczów, które już się zaczęły (kupon z pamięci przeglądarki po kilku godzinach). */
export const bezWygaslych = (lista: PozycjaKuponu[], teraz: Date = new Date()): PozycjaKuponu[] =>
  lista.filter((p) => Date.parse(p.start_utc) > teraz.getTime());

export const kursLaczny = (lista: Pick<PozycjaKuponu, 'kurs'>[]): number => lista.reduce((a, p) => a * p.kurs, 1);

/** Możliwa wygrana: stawka × (1 − podatek) × kurs łączny (słowniczek: docs/jezyk-interfejsu.md). */
export const mozliwaWygrana = (stawka: number, kurs: number, podatek: number = PODATEK): number => stawka * (1 - podatek) * kurs;

/** Stawka z pola (przecinek lub kropka, spacje dozwolone); null = pusta lub nieprawidłowa. */
export function czytajStawke(s: string): number | null {
  const t = s.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const x = Number(t);
  return Number.isFinite(x) ? x : null;
}
export const stawkaPoprawna = (x: number | null): x is number => x != null && x >= STAWKA_MIN - 1e-9 && x <= STAWKA_MAKS + 1e-9;

// ---------------------------------------------------------------- pamięć przeglądarki

const jestLiczba = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const pewnoscOk = (x: unknown) => x === null || (jestLiczba(x) && x >= 0 && x <= 1);

/** Tablica liczb całkowitych ≥ −1 (−1 = brak rozbicia) długości co najmniej n (okna z pamięci przeglądarki); inaczej null. */
const tablicaLiczb = (x: unknown, n: number): number[] | null =>
  Array.isArray(x) && x.length >= n && x.every((v) => Number.isInteger(v) && v >= -1) ? (x as number[]) : null;

/** Pozycja z pamięci przeglądarki: tylko kompletne i sensowne wpisy (stary format albo ręczna edycja = pomijamy). */
function naprawPozycje(x: unknown): PozycjaKuponu | null {
  if (!x || typeof x !== 'object') return null;
  const p = x as Record<string, unknown>;
  const r = p.r as Record<string, unknown> | undefined;
  const pw = p.pewnosc as Record<string, unknown> | undefined;
  const pk = p.pokrycie;
  if (typeof p.mecz !== 'string' || !jestLiczba(p.rynek) || typeof p.wybor !== 'string' || !(p.linia === null || jestLiczba(p.linia))) return null;
  if (!jestLiczba(p.kurs) || p.kurs <= 1 || typeof p.nazwa !== 'string' || typeof p.start_utc !== 'string' || Number.isNaN(Date.parse(p.start_utc))) return null;
  if (typeof p.gospodarz !== 'string' || typeof p.gosc !== 'string' || typeof p.liga !== 'string') return null;
  if (!r || typeof r.stat !== 'string' || typeof r.zakres !== 'string' || typeof r.podmiot !== 'string' || typeof r.typ !== 'string') return null;
  if (!pw || !pewnoscOk(pw.stat) || !pewnoscOk(pw.pokrycia)) return null;
  const okna = tablicaLiczb(p.okna, 12);
  const oknaGosp = tablicaLiczb(p.oknaGosp, 10);
  const pokrycie = Array.isArray(pk) && pk.length === 2 && jestLiczba(pk[0]) && jestLiczba(pk[1]) && pk[1] > 0 ? ([pk[0], pk[1]] as [number, number]) : null;
  return {
    klucz: kluczPozycji(p.mecz, p.rynek, p.wybor, p.linia as number | null),
    mecz: p.mecz,
    rynek: p.rynek,
    wybor: p.wybor,
    linia: p.linia as number | null,
    kurs: p.kurs,
    nazwa: p.nazwa,
    gospodarz: p.gospodarz,
    gosc: p.gosc,
    liga: p.liga,
    start_utc: p.start_utc,
    r: { stat: r.stat, zakres: r.zakres, podmiot: r.podmiot, typ: r.typ, ...(typeof r.grupa === 'string' ? { grupa: r.grupa } : {}) },
    pewnosc: { stat: pw.stat as number | null, pokrycia: pw.pokrycia as number | null },
    pokrycie,
    ...(okna ? { okna } : {}),
    ...(oknaGosp ? { oknaGosp } : {}),
    ...(typeof p.laczony === 'boolean' ? { laczony: p.laczony } : {}),
  };
}

export interface ZapisKuponu {
  wersja: 1;
  pozycje: PozycjaKuponu[];
  /** Ostatnio wpisana stawka (tekst pola). */
  stawka: string;
}
export const KUPON_PUSTY: ZapisKuponu = { wersja: 1, pozycje: [], stawka: '10' };

/** Odczyt kuponu z pamięci przeglądarki: błędne wpisy, duplikaty, sprzeczności i mecze, które się zaczęły, wypadają. */
export function naprawKupon(x: unknown, teraz: Date = new Date()): ZapisKuponu {
  if (!x || typeof x !== 'object' || (x as { wersja?: unknown }).wersja !== 1) return { ...KUPON_PUSTY };
  const z = x as { pozycje?: unknown; stawka?: unknown };
  let lista: PozycjaKuponu[] = [];
  for (const y of Array.isArray(z.pozycje) ? z.pozycje : []) {
    const p = naprawPozycje(y);
    if (p && !lista.some((q) => q.klucz === p.klucz) && !sprzecznaZ(lista, p) && lista.length < MAKS_POZYCJI) lista.push(p);
  }
  lista = bezWygaslych(lista, teraz);
  const stawka = typeof z.stawka === 'string' && z.stawka.length <= 12 ? z.stawka : KUPON_PUSTY.stawka;
  return { wersja: 1, pozycje: lista, stawka };
}

export function czytajKupon(magazyn: Pick<Storage, 'getItem'> | null | undefined, klucz: string, teraz: Date = new Date()): ZapisKuponu {
  try {
    const s = magazyn?.getItem(klucz);
    return s ? naprawKupon(JSON.parse(s), teraz) : { ...KUPON_PUSTY };
  } catch {
    return { ...KUPON_PUSTY };
  }
}
export function zapiszKupon(magazyn: Pick<Storage, 'setItem'> | null | undefined, klucz: string, k: ZapisKuponu): void {
  try {
    magazyn?.setItem(klucz, JSON.stringify(k));
  } catch {
    /* prywatne okno albo pełna pamięć: kupon żyje do zamknięcia karty */
  }
}

// ---------------------------------------------------------------- łączna szansa (z korektą BetBuildera)

/** Dane symulatora: wspólne parametry (indeks.json) i rozkłady meczów (mecz/<id>.json, pole `symulator`). */
export interface Symulacja {
  wspolne: Wspolne | null;
  mecze: Record<string, Record<string, Rozklad> | null | undefined>;
}

export interface GrupaKuponu {
  mecz: string;
  pozycje: PozycjaKuponu[];
  betbuilder: boolean;
  /** Kurs meczu na kuponie: kurs zdarzenia albo łączny kurs BetBuildera (sprawdzony albo orientacyjny). */
  kurs: number;
  iloczyn: number;
  /** Łączna szansa zdarzeń meczu (0–1); null = brak pewności w wybranym modelu. */
  szansa: number | null;
  /** BetBuilder bez symulacji meczu (rozkłady jeszcze się wczytują albo mecz ich nie ma): szansa = iloczyn. */
  bezKorekty?: boolean;
  /** Zdarzenia z meczu wykluczają się w symulacji (prawie nigdy nie wchodzą razem). */
  sprzeczne?: boolean;
  /** BetBuilder ze sprawdzonym łącznym kursem; bez tego pola kurs jest orientacyjny. */
  sprawdzony?: boolean;
  /** BetBuilder, którego nie da się złożyć albo nie wiadomo, czy się da. */
  przeszkoda?: PrzeszkodaBB;
}
/**
 * `spoza` = tych zdarzeń nie ma na liście BetBuildera meczu, `zestaw` = wszystkie są na liście, ale razem nie wchodzą,
 * `niewiadomo` = nie znamy listy meczu. Tylko ostrzeżenie: zdarzenie zostaje na kuponie.
 */
export type PrzeszkodaBB = { powod: 'spoza'; pozycje: PozycjaKuponu[] } | { powod: 'zestaw' } | { powod: 'niewiadomo' };
export interface PodsumowanieKuponu {
  grupy: GrupaKuponu[];
  /** Kurs łączny (BetBuilder ze sprawdzonym kursem, a bez niego z orientacyjnym). */
  kurs: number;
  /** Iloczyn kursów wszystkich zdarzeń. */
  iloczyn: number;
  /** Czy któryś BetBuilder ma kurs niesprawdzony (kurs łączny orientacyjny). */
  orientacyjny: boolean;
  /** Pewność kuponu (łączna szansa po korekcie); null = któreś zdarzenie bez pewności w modelu. */
  szansa: number | null;
  szansaSurowa: number | null;
  bezKorekty: boolean;
  sprzeczne: boolean;
}

/** Kolejność grup: start meczu, potem kolejność dodania. */
function grupuj(lista: PozycjaKuponu[]): PozycjaKuponu[][] {
  const mapa = new Map<string, PozycjaKuponu[]>();
  for (const p of lista) {
    const g = mapa.get(p.mecz);
    if (g) g.push(p);
    else mapa.set(p.mecz, [p]);
  }
  return [...mapa.values()].sort((a, b) => a[0]!.start_utc.localeCompare(b[0]!.start_utc));
}

/** Wejście algorytmu kuponów zbudowane z pozycji jednego meczu (pewność w wybranym modelu). */
function wejscieGrupy(g: PozycjaKuponu[], model: Model, sym: Symulacja): WejscieK {
  const rynki: Record<string, RynekK> = {};
  for (const p of g) rynki[String(p.rynek)] = { ...p.r };
  const m = g[0]!;
  return {
    format: 1,
    wygenerowano: null,
    rynki,
    symulator: sym.wspolne,
    mecze: [{ id: m.mecz, liga: m.liga, start_utc: m.start_utc, gospodarz: m.gospodarz, gosc: m.gosc, symulator: sym.mecze[m.mecz] ?? null }],
    zdarzenia: g.map((p): WierszK => {
      const pw = pewnoscPozycji(p, model) ?? 0;
      return [0, p.rynek, p.wybor, p.linia, p.kurs, 1, pw, pw * p.kurs - 1, [], p.nazwa];
    }),
  };
}

/** Próbki symulatora trzymane między przeliczeniami (klucz: mecz + zdarzenia), żeby nie losować przy każdym renderze. */
const pamiecProbek = new Map<string, Probki>();
function probkiGrupy(we: WejscieK, g: PozycjaKuponu[]): Probki {
  const k = `${g[0]!.mecz}|${g.map((p) => p.klucz).sort().join(',')}|${we.mecze[0]!.symulator ? 1 : 0}`;
  let pr = pamiecProbek.get(k);
  if (!pr) {
    if (pamiecProbek.size > 200) pamiecProbek.clear();
    pr = new Probki(we);
    pamiecProbek.set(k, pr);
  }
  return pr;
}

const grupaBBKuponu = (g: PozycjaKuponu[]): GrupaBB => grupaBB(g[0]!.mecz, g);

/** Czego brakuje, żeby połączyć zdarzenia z jednego meczu (tylko z list BetBuildera, bez sprawdzania zestawu). */
export function przeszkodaBB(g: PozycjaKuponu[]): PrzeszkodaBB | null {
  if (g.length < 2) return null;
  const spoza = g.filter((p) => p.laczony === false);
  if (spoza.length) return { powod: 'spoza', pozycje: spoza };
  return g.some((p) => p.laczony == null) ? { powod: 'niewiadomo' } : null;
}

/** Grupy kuponu, o których łączny kurs warto zapytać: bez zestawów, które na pewno nie wejdą. */
export const grupyDoSprawdzenia = (s: PodsumowanieKuponu): GrupaBB[] =>
  s.grupy.filter((g) => g.betbuilder && !g.sprzeczne && g.przeszkoda?.powod !== 'spoza').map((g) => grupaBBKuponu(g.pozycje));

/**
 * Łączna szansa i kurs zdarzeń z jednego meczu (jak grupaMeczu w kupony.ts, bez odrzucania par nakładających się).
 * Sprawdzony kurs zastępuje orientacyjny; zestaw, którego nie da się połączyć, zostaje z kursem orientacyjnym i przeszkodą.
 */
export function grupaKuponu(g: PozycjaKuponu[], model: Model, sym: Symulacja, kursy?: KursyGrup): GrupaKuponu {
  const w = grupaOrientacyjna(g, model, sym);
  if (!w.betbuilder || w.sprzeczne) return w;
  const spr = kursy?.get(grupaBBKuponu(g).klucz);
  if (spr && 'kurs' in spr) return { ...w, kurs: spr.kurs, sprawdzony: true };
  const lista = przeszkodaBB(g);
  const przeszkoda = spr && lista?.powod !== 'spoza' ? ({ powod: 'zestaw' } as const) : lista;
  return przeszkoda ? { ...w, przeszkoda } : w;
}

function grupaOrientacyjna(g: PozycjaKuponu[], model: Model, sym: Symulacja): GrupaKuponu {
  const iloczyn = kursLaczny(g);
  const p = g.map((x) => pewnoscPozycji(x, model));
  const baza = { mecz: g[0]!.mecz, pozycje: g, betbuilder: g.length > 1, iloczyn };
  if (p.some((x) => x == null)) return { ...baza, kurs: iloczyn, szansa: null };
  const pIl = (p as number[]).reduce((a, x) => a * x, 1);
  if (g.length === 1) return { ...baza, kurs: iloczyn, szansa: pIl };
  const we = wejscieGrupy(g, model, sym);
  const pr = probkiGrupy(we, g);
  const wsp = pr.wspolneTrafienia(g.map((_, i) => i));
  if (!wsp) return { ...baza, kurs: iloczyn, szansa: pIl, bezKorekty: true };
  if (wsp.razem < MIN_RAZEM) return { ...baza, kurs: iloczyn, szansa: 0, sprzeczne: true };
  const w = wsp.razem / pr.n / wsp.pKazde.reduce((a, x) => a * x, 1);
  const szansa = Math.min(pIl * w, Math.min(...(p as number[])));
  return { ...baza, kurs: (iloczyn * pIl) / szansa, szansa };
}

/** Pewność i kurs całego kuponu. Korekta kalibracyjna tylko dla modelu statystycznego (jak ekran Kupony). */
export function podsumuj(lista: PozycjaKuponu[], model: Model, sym: Symulacja, korekta?: Korekta | null, kursy?: KursyGrup): PodsumowanieKuponu {
  const grupy = grupuj(lista).map((g) => grupaKuponu(g, model, sym, kursy));
  const kurs = grupy.reduce((a, g) => a * g.kurs, 1);
  const iloczyn = grupy.reduce((a, g) => a * g.iloczyn, 1);
  const surowa = grupy.some((g) => g.szansa == null) ? null : grupy.reduce((a, g) => a * g.szansa!, 1);
  const c = model === 'stat' && lista.length ? wspolczynnikKorekty(kurs, korekta) : 1;
  return {
    grupy,
    kurs,
    iloczyn,
    orientacyjny: grupy.some((g) => g.betbuilder && !g.sprzeczne && !g.sprawdzony),
    szansa: surowa == null ? null : surowa * c,
    szansaSurowa: surowa,
    bezKorekty: grupy.some((g) => g.bezKorekty),
    sprzeczne: grupy.some((g) => g.sprzeczne),
  };
}

/** Czy nowe zdarzenie wyklucza się w symulacji z pozycjami tego samego meczu (sprawdzenie po wczytaniu rozkładów). */
export function sprzecznaWSymulacji(lista: PozycjaKuponu[], nowa: PozycjaKuponu, sym: Symulacja): boolean {
  const g = [...lista.filter((p) => p.mecz === nowa.mecz && p.klucz !== nowa.klucz), nowa];
  if (g.length < 2) return false;
  return !!grupaKuponu(g, 'stat', { ...sym }).sprzeczne;
}

// ---------------------------------------------------------------- pozycje z danych strony

/** Pokrycie Forma 5 obu drużyn z okien pokryć (int[12]): [trafienia, mecze]; null bez meczów. */
export function pokrycieF5(okna: number[] | null | undefined): [number, number] | null {
  return Array.isArray(okna) && okna.length >= 2 && (okna[1] ?? 0) > 0 ? [okna[0]!, okna[1]!] : null;
}

/** Pozycja kuponu ze zdarzenia z typy.json / indeks.json (ekrany Pokrycia i Mecz). */
export function pozycjaZTypu(t: Typ, m: Pick<MeczNaglowek, 'id' | 'gospodarz' | 'gosc' | 'liga' | 'start_utc' | 'betbuilder'>, rynki: Record<string, RynekOpis>): PozycjaKuponu | null {
  const r = rynki[t.rynek];
  if (!r || !(t.kurs > 1)) return null;
  return {
    klucz: kluczPozycji(m.id, t.rynek, t.wybor, t.linia),
    mecz: m.id,
    rynek: t.rynek,
    wybor: t.wybor,
    linia: t.linia,
    kurs: t.kurs,
    nazwa: etykieta(t, rynki, m),
    gospodarz: m.gospodarz,
    gosc: m.gosc,
    liga: m.liga,
    start_utc: m.start_utc,
    r: { stat: r.stat, zakres: r.zakres, podmiot: r.podmiot, typ: r.typ, ...(r.grupa ? { grupa: r.grupa } : {}) },
    pewnosc: { stat: widokModelu(t, 'stat')?.pewnosc ?? null, pokrycia: widokModelu(t, 'pokrycia')?.pewnosc ?? null },
    pokrycie: pokrycieF5(t.pokrycia_okna),
    okna: Array.isArray(t.pokrycia_okna) && t.pokrycia_okna.length >= 12 ? t.pokrycia_okna : null,
    oknaGosp: oknaGospodarza(t.pokrycia, t.pokrycia_gosp),
    laczony: m.betbuilder == null ? null : t.laczony,
  };
}

/** Rynek 1X2 meczu (gole, cały mecz) w słowniku rynków indeksu. */
export function rynek1x2(rynki: Record<string, RynekOpis>): number | null {
  for (const [id, r] of Object.entries(rynki)) if (r.typ === '1x2' && r.stat === 'gole' && r.zakres === 'mecz') return Number(id);
  return null;
}

/**
 * Pozycja z kafla 1X2 na liście meczów. Zdarzenie z rankingu indeksu (gdy jest) daje pokrycie i pewność obu modeli;
 * bez niego pewność modelu statystycznego z nagłówka meczu (`pewnosci_1x2`).
 */
export function pozycja1x2(m: MeczNaglowek, wybor: '1' | 'X' | '2', rynki: Record<string, RynekOpis>, typyMeczu: Typ[] = []): PozycjaKuponu | null {
  const i = ['1', 'X', '2'].indexOf(wybor);
  const kurs = m.kursy_1x2[i];
  const rynek = rynek1x2(rynki);
  if (kurs == null || rynek == null) return null;
  const t = typyMeczu.find((x) => x.rynek === rynek && x.wybor === wybor);
  if (t) return pozycjaZTypu({ ...t, kurs }, m, rynki);
  const typ: Typ = {
    rynek, wybor, linia: null, kurs, laczony: m.laczony_1x2?.[i] ?? false, pewnosc: m.pewnosci_1x2[i] ?? null, uczciwy: null, value: null, value_12: null,
    p_model: null, p_rynek: null, zwrot: 0, flagi: [], pokrycia: null, etykieta: '', opis: '',
  };
  return pozycjaZTypu(typ, m, rynki);
}
