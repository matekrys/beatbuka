// Atrapa bramki: działa w przeglądarce, bez sieci. Udaje zachowanie Workera z planu Etapu 6
// (limity, 30 min „świeże bez limitu”, „czy warto”), żeby strona była kompletna przed wdrożeniem bramki.
import { czyWarto, PROGI_DOMYSLNE } from '../logika/czyWarto';
import { dzienPL } from '../logika/format';
import { policzStatystyki } from '../logika/statystyki';
import type { Swiezosc } from '../typy';
import type {
  Bramka, KuponZapisany, StanBramki, StatusKuponu, Uzytkownik, WynikLogowania, ZakresHistorii,
} from './typy';

const KLUCZ = 'bb.atrapa';
const LIMIT_ODSWIEZ = 3;
const LIMIT_ZAPIS = 30;

interface Pamiec {
  sesja: { ksywka: string; rola: Uzytkownik['rola']; metoda: Uzytkownik['metoda'] } | null;
  odswiezenia: { czas_utc: string; kto: string; zuzyl: boolean }[];
}

function czytaj(): Pamiec {
  try {
    const s = localStorage.getItem(KLUCZ);
    if (s) return JSON.parse(s) as Pamiec;
  } catch {
    /* prywatne okno albo zablokowany storage: atrapa działa w pamięci */
  }
  return { sesja: null, odswiezenia: [] };
}
let pamiec: Pamiec = czytaj();
function zapisz(): void {
  try {
    localStorage.setItem(KLUCZ, JSON.stringify(pamiec));
  } catch {
    /* jw. */
  }
}

const czekaj = (ms: number) => new Promise((r) => setTimeout(r, ms));
const siec = () => czekaj(180 + Math.random() * 220);

// ---------------------------------------------------------------- przykładowe kupony (deterministyczne)

function losowa(ziarno: number): () => number {
  let s = ziarno >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRZYKLADY = [
  ['Lech – Legia', 'Rożne pow. 8,5'], ['Arsenal – Chelsea', 'Obie strzelą: tak'], ['Inter – Genoa', 'Wygrana Inter'],
  ['Real Sociedad – Real Madryt', 'Gole pow. 2,5'], ['Coventry – Ipswich', 'Kartki pow. 3,5'], ['Raków – Pogoń', 'Lech lub remis'],
  ['Barnsley – Wycombe', 'Rożne pon. 11,5'], ['Bayern – Hertha', 'Bayern (−1,5)'], ['Leverkusen – Lipsk', 'Strzały celne pow. 8,5'],
  ['Slovan Liberec – Baník', 'Gole pon. 3,5'], ['Huddersfield – Stevenage', 'Wygrana Huddersfield'], ['Oxford – Sheffield W.', 'Kartki pow. 4,5'],
];
const PRZEDZIALY: [string, number, number][] = [['2,5–3,5', 2.5, 3.5], ['3,5–5', 3.5, 5], ['5–10', 5, 10], ['100+', 100, 400]];

function przykladoweKupony(kto: string, ziarno: number, ile: number): KuponZapisany[] {
  const r = losowa(ziarno);
  const teraz = Date.now();
  const out: KuponZapisany[] = [];
  for (let i = 0; i < ile; i++) {
    const [przedzial, od, doo] = PRZEDZIALY[Math.floor(r() * (r() < 0.12 ? 4 : 3))];
    const kurs = Math.round((od + r() * (doo - od)) * 100) / 100;
    const n = przedzial === '100+' ? 9 : 2 + Math.floor(r() * 3);
    const szansa = 0.93 / kurs;
    const p = szansa ** (1 / n);
    const dni = Math.floor(i * 0.9 + r() * 2);
    const otwarty = dni < 1;
    let wszedl = true;
    const zdarzenia = Array.from({ length: n }, (_, j) => {
      const [mecz, nazwa] = PRZYKLADY[Math.floor(r() * PRZYKLADY.length)];
      const trafil = r() < p + 0.02;
      if (!trafil) wszedl = false;
      const status: StatusKuponu = otwarty && j > 0 ? 'otwarty' : trafil ? 'wygrany' : 'przegrany';
      return { mecz, nazwa, kurs: Math.round(kurs ** (1 / n) * 100) / 100, pewnosc: Math.round(p * 100) / 100, status };
    });
    const status: StatusKuponu = otwarty ? 'otwarty' : wszedl ? 'wygrany' : 'przegrany';
    const podatek = r() < 0.75 ? 0.12 : 0;
    out.push({
      id: `${kto}-${i}`,
      utworzono: new Date(teraz - dni * 86_400_000 - r() * 3_600_000 * 8).toISOString(),
      kto,
      przedzial,
      kurs,
      stawka: 1,
      podatek,
      zagrany: r() < 0.8,
      status,
      wyplata: status === 'wygrany' ? Math.round(kurs * (1 - podatek) * 100) / 100 : status === 'otwarty' ? null : 0,
      zdarzenia,
    });
  }
  return out;
}

const KUPONY: Record<ZakresHistorii, KuponZapisany[]> = {
  moje: przykladoweKupony('Ty', 7, 34),
  apka: przykladoweKupony('Apka', 11, 60),
  wszyscy: [...przykladoweKupony('Ty', 7, 34), ...przykladoweKupony('Tomek', 3, 41), ...przykladoweKupony('Kuba', 5, 22)],
};

// ---------------------------------------------------------------- atrapa

export function utworzAtrape(swiezosc: () => Promise<Swiezosc | null>): Bramka {
  const dzis = () => dzienPL(new Date());
  const uzyteDzis = () => pamiec.odswiezenia.filter((o) => o.zuzyl && o.kto === pamiec.sesja?.ksywka && dzienPL(o.czas_utc) === dzis()).length;

  const uzytkownik = (): Uzytkownik | null => {
    const s = pamiec.sesja;
    if (!s) return null;
    const admin = s.rola === 'admin';
    return {
      ...s,
      limity: {
        odswiez: { uzyte: uzyteDzis(), limit: admin ? null : LIMIT_ODSWIEZ },
        zapis: { uzyte: 0, limit: admin ? null : LIMIT_ZAPIS },
      },
    };
  };

  const ostatnie = async () => {
    const sw = await swiezosc();
    const przycisk = pamiec.odswiezenia.at(-1);
    const daneUtc = sw?.dane_utc ?? new Date(0).toISOString();
    if (przycisk && przycisk.czas_utc > daneUtc) return { sw, daneUtc, ost: { czas_utc: przycisk.czas_utc, kto: przycisk.kto } };
    return { sw, daneUtc, ost: { czas_utc: daneUtc, kto: null } };
  };

  const zaloguj = (ksywka: string, rola: Uzytkownik['rola'], metoda: Uzytkownik['metoda']): WynikLogowania => {
    pamiec.sesja = { ksywka, rola, metoda };
    zapisz();
    return { status: 'ok', uzytkownik: uzytkownik()! };
  };

  return {
    rodzaj: 'atrapa',
    async ja() {
      await czekaj(60);
      return uzytkownik();
    },
    async zalogujGoogle() {
      await czekaj(500);
      return zaloguj('Autor', 'admin', 'google');
    },
    async zalogujKodem(kod: string) {
      await siec();
      const k = kod.trim().toUpperCase();
      const m = /^([A-ZĄĆĘŁŃÓŚŹŻ]{2,16})-([A-Z2-9]{4,8})$/.exec(k);
      if (!m) return { status: 'blad', komunikat: 'Kod ma postać NAZWA-XXXXXX, np. TOMEK-7K2Q9M.' };
      const nazwa = m[1].charAt(0) + m[1].slice(1).toLowerCase();
      return zaloguj(nazwa, m[1] === 'ADMIN' ? 'admin' : 'uzytkownik', 'kod');
    },
    async wyloguj() {
      pamiec.sesja = null;
      zapisz();
    },
    async stan(): Promise<StanBramki> {
      await siec();
      const { sw, daneUtc, ost } = await ostatnie();
      const ostPrzycisk = pamiec.odswiezenia.at(-1);
      const w_toku = Boolean(ostPrzycisk?.zuzyl && Date.now() - Date.parse(ostPrzycisk.czas_utc) < 20 * 60_000 && ostPrzycisk.czas_utc > daneUtc);
      return {
        ostatnie: ost,
        dane_utc: daneUtc,
        w_toku,
        podpowiedz: czyWarto({
          teraz: new Date(),
          ostatnie: ost.czas_utc,
          migawkaDzien: sw?.migawka_dzien ?? null,
          mecze: sw?.mecze ?? [],
          progi: PROGI_DOMYSLNE,
        }),
      };
    },
    async odswiez() {
      await siec();
      const u = uzytkownik();
      if (!u) return { uruchomiono: false, zuzytoLimit: false, komunikat: 'Zaloguj się, żeby odświeżyć dane.' };
      const { ost } = await ostatnie();
      const wiekMin = (Date.now() - Date.parse(ost.czas_utc)) / 60_000;
      if (wiekMin < PROGI_DOMYSLNE.swiezeMin) {
        return { uruchomiono: false, zuzytoLimit: false, komunikat: 'Dane są świeże. Wczytałem najnowsze bez zużycia limitu.' };
      }
      const { limit, uzyte } = u.limity.odswiez;
      if (limit != null && uzyte >= limit) {
        return { uruchomiono: false, zuzytoLimit: false, komunikat: `Dzisiejszy limit odświeżeń (${limit}) jest wykorzystany. Wraca o północy.` };
      }
      pamiec.odswiezenia.push({ czas_utc: new Date().toISOString(), kto: u.ksywka, zuzyl: true });
      zapisz();
      return {
        uruchomiono: true,
        zuzytoLimit: limit != null,
        komunikat: 'Atrapa: w prawdziwej bramce ruszyłby teraz przebieg „Pobierz dane” (ok. 10 min).',
      };
    },
    async kupony(zakres) {
      await siec();
      if (!pamiec.sesja) return [];
      return [...KUPONY[zakres]].sort((a, b) => b.utworzono.localeCompare(a.utworzono));
    },
    async statystyki(zakres, podatek, filtr) {
      await siec();
      return policzStatystyki(KUPONY[zakres], podatek, filtr);
    },
    admin: {
      async osoby() {
        await siec();
        return [
          { id: '1', ksywka: 'Autor', email: 'autor@•••.com', rola: 'admin', metoda: 'google', aktywna: true, limity: { odswiez: 0, zapis: 0 }, ostatnio: new Date(Date.now() - 5 * 60_000).toISOString(), kupony: 34, bilans: 3.42 },
          { id: '2', ksywka: 'Tomek', email: 'tomek@•••.com', rola: 'uzytkownik', metoda: 'google', aktywna: true, limity: { odswiez: 3, zapis: 30 }, ostatnio: new Date(Date.now() - 3 * 3_600_000).toISOString(), kupony: 41, bilans: -4.1 },
          { id: '3', ksywka: 'Kuba', email: '— (kod KUBA-••9M)', rola: 'uzytkownik', metoda: 'kod', aktywna: true, limity: { odswiez: 3, zapis: 30 }, ostatnio: new Date(Date.now() - 2 * 86_400_000).toISOString(), kupony: 22, bilans: 1.86 },
          { id: '4', ksywka: 'Michał', email: 'michal@•••.com', rola: 'uzytkownik', metoda: 'google', aktywna: false, limity: { odswiez: 1, zapis: 10 }, ostatnio: null, kupony: 0, bilans: 0 },
        ];
      },
      async prosby() {
        await siec();
        return [
          { id: 'p1', email: 'nieznany.adres@•••.com', kiedy: new Date(Date.now() - 50 * 60_000).toISOString() },
          { id: 'p2', email: 'szwagier@•••.pl', kiedy: new Date(Date.now() - 26 * 3_600_000).toISOString() },
        ];
      },
      async ustawienia() {
        await siec();
        return { limitOdswiez: LIMIT_ODSWIEZ, limitZapis: LIMIT_ZAPIS, progi: PROGI_DOMYSLNE };
      },
      async zuzycieApi() {
        await siec();
        return [
          { zrodlo: 'API-Football', dzis: 81, limitDzien: 100, miesiac: 81, limitMiesiac: null },
          { zrodlo: 'OddsPapi', dzis: 3, limitDzien: 8, miesiac: 3, limitMiesiac: 240 },
          { zrodlo: 'Superbet', dzis: 214, limitDzien: null, miesiac: 214, limitMiesiac: null },
          { zrodlo: 'football-data.co.uk', dzis: 0, limitDzien: null, miesiac: 68, limitMiesiac: null },
        ];
      },
      async reczne() {
        await siec();
        return [
          { klucz: 'a', mecz: 'GKS Tychy – Chrobry Głogów', zdarzenie: 'Rożne pow. 8,5', kupony: 2, powod: '1. liga: brak statystyk meczowych w źródłach' },
          { klucz: 'b', mecz: 'Odra Opole – Ruch Chorzów', zdarzenie: 'Kartki pow. 4,5', kupony: 1, powod: 'Puchar Polski: brak statystyk meczowych' },
        ];
      },
      async zlecenia() {
        await siec();
        return [
          { id: 'z1', nazwa: 'Codzienny 2,5–3,5', przedzial: '2,5–3,5', okno: 'mecze dnia', kiedy: 'codziennie 5:00', aktywne: true, kupony: 30, bilans: 1.24 },
          { id: 'z2', nazwa: 'Codzienny 5–10', przedzial: '5–10', okno: 'mecze dnia', kiedy: 'codziennie 5:00', aktywne: true, kupony: 30, bilans: -6.8 },
          { id: 'z3', nazwa: 'Weekend 5–10', przedzial: '5–10', okno: 'pt 18:00 – nd 23:59', kiedy: 'piątek 12:00', aktywne: true, kupony: 4, bilans: 5.3 },
          { id: 'z4', nazwa: 'Loteria 100+', przedzial: '100+', okno: 'mecze dnia', kiedy: 'codziennie 5:00', aktywne: false, kupony: 30, bilans: -30 },
        ];
      },
      async dziennik() {
        await siec();
        const t = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
        return [
          { czas: t(5), kto: 'Autor', akcja: 'logowanie', opis: 'Google' },
          { czas: t(42), kto: 'Tomek', akcja: 'zapis', opis: 'kupon 3,5–5, kurs 4,12, zagrany' },
          { czas: t(65), kto: 'Tomek', akcja: 'odswiezenie', opis: 'przebieg uruchomiony (2/3)' },
          { czas: t(190), kto: 'Kuba', akcja: 'odswiezenie', opis: 'dane świeże, bez limitu' },
          { czas: t(300), kto: 'Autor', akcja: 'admin', opis: 'dodano adres michal@•••.com' },
          { czas: t(1440), kto: 'Kuba', akcja: 'logowanie', opis: 'kod KUBA-••9M' },
        ];
      },
    },
  };
}
