// Atrapa bramki: działa w przeglądarce, bez sieci. Udaje zachowanie Workera z planu Etapu 6
// (limity, 30 min „świeże bez limitu”, „czy warto”), żeby strona była kompletna przed wdrożeniem bramki.
import { czyWarto, PROGI_DOMYSLNE } from '../logika/czyWarto';
import { dzienPL } from '../logika/format';
import { CELE_APKI, MIEJSCA_APKI, MODELE_APKI, PROGI_APKI, WARIANTY_APKI, policzKombinacje, policzStatystyki, wKombinacji } from '../logika/statystyki';
import { T } from '../teksty';
import type { Swiezosc } from '../typy';
import {
  BladBramki,
  type Bramka, type KuponZapisany, type WariantBb, type Osoba, type StanBramki, type StatusKuponu, type Uzytkownik, type WpisRozliczenia, type WynikLogowania,
  type ZakresHistorii,
} from './typy';

const KLUCZ = 'bb.atrapa';
const LIMIT_ODSWIEZ = 3;
/** Techniczna ochrona przed botami (bramka: 500 zapisów na dobę); normalny użytkownik jej nie zauważa. */
const LIMIT_ZAPIS = 500;

interface Pamiec {
  sesja: { ksywka: string; rola: Uzytkownik['rola']; metoda: Uzytkownik['metoda'] } | null;
  odswiezenia: { czas_utc: string; kto: string; zuzyl: boolean }[];
  /** Kupony zapisane w trybie demonstracyjnym (tylko ta przeglądarka). */
  zapisane?: KuponZapisany[];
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
  ['Lech – Legia', 'Rożne: powyżej 8,5'], ['Arsenal – Chelsea', 'Obie drużyny strzelą: tak'], ['Inter – Genoa', 'Inter: wygrana'],
  ['Real Sociedad – Real Madryt', 'Gole: powyżej 2,5'], ['Coventry – Ipswich', 'Kartki: powyżej 3,5'], ['Raków – Pogoń', 'Raków lub remis'],
  ['Barnsley – Wycombe', 'Rożne: poniżej 11,5'], ['Bayern – Hertha', 'Handicap: Bayern (−1,5)'], ['Leverkusen – Lipsk', 'Strzały celne: powyżej 8,5'],
  ['Slovan Liberec – Baník', 'Gole: poniżej 3,5'], ['Huddersfield – Stevenage', 'Huddersfield: wygrana'], ['Oxford – Sheffield W.', 'Kartki: powyżej 4,5'],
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

type BrakAtrapy = { przedzial: string; model: string; prog: number; wariant: WariantBb; wariantBb: WariantBb; miejsce: number; dzien: string };

/**
 * Kupony dzienne apki od 2026-12-11: 90 kombinacji (cel ~2,5/~3,5/~5 × model × próg 70–90% × wariant BetBuildera),
 * z każdej najlepszy kupon i 2 alternatywy, przez 7 dni. Wyższy próg i „Tylko BetBuilder” częściej nie dają kuponu,
 * Model pokryć deklaruje wyższą szansę, niż trafia (żeby zestawienie miało co pokazać).
 */
function kuponyApki(): { kupony: KuponZapisany[]; braki: BrakAtrapy[] } {
  const r = losowa(23);
  const teraz = Date.now();
  const kupony: KuponZapisany[] = [];
  const braki: BrakAtrapy[] = [];
  const CEL: Record<string, number> = { '~2,5': 2.5, '~3,5': 3.5, '~5': 5 };
  for (let d = 6; d >= 0; d--) {
    const dzien = new Date(teraz - d * 86_400_000);
    for (const przedzial of CELE_APKI) {
      for (const model of MODELE_APKI) {
        for (const prog of PROGI_APKI) {
          for (const wariant of WARIANTY_APKI) {
            const pBraku = (model === 'stat' ? (prog - 0.7) * 3.5 : (prog - 0.7) * 0.8) + (wariant === 'tylko' ? 0.15 : 0);
            if (r() < pBraku) {
              braki.push({ przedzial, model, prog, wariant, wariantBb: wariant, miejsce: 0, dzien: dzienPL(dzien) });
              continue;
            }
            for (const miejsce of MIEJSCA_APKI) {
              if (miejsce > 0 && r() < 0.15 * miejsce) break;
              const kurs = Math.round(CEL[przedzial]! * (1 + r() * 0.12) * 100) / 100;
              const n = 2 + Math.floor(r() * 4);
              const szansa = Math.min(0.92, (model === 'stat' ? 0.97 - miejsce * 0.05 : 1.25 + (prog - 0.7)) / kurs);
              const faktyczna = model === 'stat' ? szansa * (0.92 + (prog - 0.7) * 0.4) : szansa * 0.74;
              const otwarty = d === 0;
              const trafil = r() < faktyczna;
              const p = szansa ** (1 / n);
              const zdarzenia = Array.from({ length: n }, (_, j) => {
                const [mecz, nazwa] = PRZYKLADY[Math.floor(r() * PRZYKLADY.length)];
                const status: StatusKuponu = otwarty ? 'otwarty' : trafil || j < n - 1 ? 'wygrany' : 'przegrany';
                return { mecz, nazwa, kurs: Math.round(kurs ** (1 / n) * 100) / 100, pewnosc: Math.max(prog, Math.round(p * 100) / 100), status, betbuilder: wariant !== 'bez' && j < 2 && (wariant === 'tylko' || r() < 0.4) };
              });
              const status: StatusKuponu = otwarty ? 'otwarty' : trafil ? 'wygrany' : 'przegrany';
              kupony.push({
                id: `apka-${d}-${przedzial}-${model}-${prog}-${wariant}-${miejsce}`,
                utworzono: new Date(dzien.getTime() - (dzien.getTime() % 86_400_000) + 4.5 * 3_600_000).toISOString(),
                kto: 'Apka',
                przedzial,
                kurs,
                stawka: 1,
                podatek: 0.12,
                zagrany: true,
                status,
                wyplata: status === 'wygrany' ? Math.round(kurs * 0.88 * 100) / 100 : otwarty ? null : 0,
                zdarzenia,
                model,
                prog,
                szansa: Math.round(szansa * 10_000) / 10_000,
                wariantBb: wariant,
                miejsce,
              });
            }
          }
        }
      }
    }
  }
  return { kupony: kupony.sort((a, b) => b.utworzono.localeCompare(a.utworzono)), braki };
}

const APKA = kuponyApki();
const OSOBY_DEMO: Record<string, { ksywka: string; ziarno: number; ile: number }> = {
  '1': { ksywka: 'Autor', ziarno: 7, ile: 34 },
  '2': { ksywka: 'Tomek', ziarno: 3, ile: 41 },
  '3': { ksywka: 'Kuba', ziarno: 5, ile: 22 },
  '4': { ksywka: 'Michał', ziarno: 9, ile: 0 },
  '5': { ksywka: 'Ola', ziarno: 13, ile: 12 },
};
const kuponyOsoby = (id: string) => {
  const o = OSOBY_DEMO[id];
  return o ? przykladoweKupony(o.ksywka, o.ziarno, o.ile) : [];
};
function kuponyZakresu(zakres: ZakresHistorii): KuponZapisany[] {
  if (zakres === 'moje') return przykladoweKupony('Ty', 7, 34);
  if (zakres === 'apka') return APKA.kupony;
  if (zakres === 'wszyscy') return [...przykladoweKupony('Ty', 7, 34), ...przykladoweKupony('Tomek', 3, 41), ...przykladoweKupony('Kuba', 5, 22)];
  return kuponyOsoby(zakres.slice('osoba:'.length));
}
const kursTekst = (x: number) => x.toFixed(2).replace('.', ',');
const blokady: Record<string, boolean> = { '4': true };
const rozliczenia: WpisRozliczenia[] = [
  { czas: new Date(Date.now() - 26 * 3_600_000).toISOString(), kto: 'Autor', obiekt: 'zdarzenie', opis: 'Odra Opole – Ruch Chorzów: Kartki: powyżej 4,5', z: 'reczny (automat)', na: 'przegrany', uwagi: 'Dane z relacji meczowej' },
  { czas: new Date(Date.now() - 50 * 3_600_000).toISOString(), kto: 'Autor', obiekt: 'kupon', opis: 'Kupon #812, kurs 4,12', z: 'przegrany', na: 'zwrot', uwagi: 'Bukmacher unieważnił kupon' },
];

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
        zapis: { uzyte: (pamiec.zapisane ?? []).filter((k) => dzienPL(k.utworzono) === dzis()).length, limit: admin ? null : LIMIT_ZAPIS },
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
      if (!m) return { status: 'blad', komunikat: T.konto.kodFormat };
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
    // tryb demonstracyjny nie ma skąd wziąć prawdziwych kursów: kupony zostają z kursem orientacyjnym
    async laczneKursy(zestawy) {
      return zestawy.map(() => ({ stan: 'nieznany' as const }));
    },
    async odswiez() {
      await siec();
      const u = uzytkownik();
      if (!u) return { uruchomiono: false, zuzytoLimit: false, komunikat: T.swiezosc.bramkaZaloguj };
      const { ost } = await ostatnie();
      const wiekMin = (Date.now() - Date.parse(ost.czas_utc)) / 60_000;
      if (wiekMin < PROGI_DOMYSLNE.swiezeMin) {
        return { uruchomiono: false, zuzytoLimit: false, komunikat: T.swiezosc.bramkaSwieze };
      }
      const { limit, uzyte } = u.limity.odswiez;
      if (limit != null && uzyte >= limit) {
        return { uruchomiono: false, zuzytoLimit: false, komunikat: T.swiezosc.bramkaLimit(limit) };
      }
      pamiec.odswiezenia.push({ czas_utc: new Date().toISOString(), kto: u.ksywka, zuzyl: true });
      zapisz();
      return {
        uruchomiono: true,
        zuzytoLimit: limit != null,
        komunikat: T.swiezosc.bramkaDemo,
      };
    },
    async zmienKsywke(ksywka) {
      await siec();
      if (!pamiec.sesja) throw new BladBramki(T.konto.wymagaLogowania, 401);
      const k = ksywka.trim();
      if (!k || k.length > 40) throw new BladBramki(T.konto.ksywkaBlad, 400);
      pamiec.sesja = { ...pamiec.sesja, ksywka: k };
      zapisz();
      return uzytkownik()!;
    },
    async kupony(zakres, kombinacja) {
      await siec();
      if (!pamiec.sesja) return [];
      const teraz = new Date().toISOString();
      const wlasne = (pamiec.zapisane ?? []).map((k) => ({ ...k, edytowalny: k.zdarzenia.every((z) => !z.start || z.start > teraz) }));
      const lista = zakres === 'moje' || zakres === 'wszyscy' ? [...wlasne, ...kuponyZakresu(zakres)] : kuponyZakresu(zakres);
      return lista.filter((k) => wKombinacji(k, kombinacja)).sort((a, b) => b.utworzono.localeCompare(a.utworzono));
    },
    async zapiszKupon(k) {
      await siec();
      const u = uzytkownik();
      if (!u) throw new BladBramki(T.kupony.zapis.zaloguj, 401);
      const { limit, uzyte } = u.limity.zapis;
      if (limit != null && uzyte >= limit) throw new BladBramki(T.kupony.zapis.limit(limit), 429);
      const teraz = new Date().toISOString();
      if (k.zdarzenia.some((z) => z.start_utc < new Date(Date.now() - 10 * 60_000).toISOString())) throw new BladBramki(T.kupony.zapis.rozpoczety, 400);
      const nowy: KuponZapisany = {
        id: `demo-${Date.now()}`,
        utworzono: teraz,
        kto: u.ksywka,
        przedzial: k.przedzial,
        kurs: k.kurs,
        stawka: k.stawka_j,
        podatek: k.podatek / 100,
        zagrany: k.zagrany,
        status: 'otwarty',
        wyplata: null,
        kursWyliczony: Math.round(k.zdarzenia.reduce((a, z) => a * z.kurs, 1) * 10000) / 10000,
        zdarzenia: k.zdarzenia.map((z) => ({ mecz: z.mecz, nazwa: z.rynek, kurs: z.kurs, pewnosc: z.pewnosc, status: 'otwarty', start: z.start_utc, betbuilder: z.betbuilder })),
        edytowalny: true,
      };
      pamiec.zapisane = [nowy, ...(pamiec.zapisane ?? [])].slice(0, 200);
      zapisz();
      return nowy;
    },
    async poprawKupon(id, z) {
      await siec();
      const k = (pamiec.zapisane ?? []).find((x) => x.id === id);
      if (!k) throw new BladBramki(T.kupony.zapis.brakKuponu, 404);
      const teraz = new Date().toISOString();
      if (k.zdarzenia.some((x) => x.start && x.start <= teraz)) throw new BladBramki(T.kupony.zapis.poStarcie, 400);
      if (z.kurs != null) k.kurs = z.kurs;
      if (z.stawka_j != null) k.stawka = z.stawka_j;
      if (z.podatek != null) k.podatek = z.podatek / 100;
      if (z.zagrany != null) k.zagrany = z.zagrany;
      zapisz();
      return { ...k, edytowalny: true };
    },
    async statystyki(zakres, podatek, filtr, kombinacja) {
      await siec();
      const s = policzStatystyki(kuponyZakresu(zakres).filter((k) => wKombinacji(k, kombinacja)), podatek, filtr);
      return zakres === 'apka' ? { ...s, braki: APKA.braki.filter((b) => wKombinacji({ ...b, model: b.model as 'stat' }, kombinacja)).length } : s;
    },
    async kombinacje(podatek, miejsce) {
      await siec();
      return policzKombinacje(APKA.kupony, APKA.braki, podatek, miejsce ?? null);
    },
    admin: {
      async osoby() {
        await siec();
        const godz = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
        const baza: [string, string, Osoba['rola'], Osoba['metoda'], string | null, string][] = [
          ['1', 'autor@•••.com', 'admin', 'google', godz(0.1), godz(24 * 40)],
          ['2', 'tomek@•••.com', 'uzytkownik', 'google', godz(3), godz(24 * 31)],
          ['3', 'kuba@•••.com', 'uzytkownik', 'google', godz(49), godz(24 * 27)],
          ['5', 'ola@•••.pl', 'uzytkownik', 'google', godz(7), godz(24 * 2)],
          ['4', 'michal@•••.com', 'uzytkownik', 'google', null, godz(24 * 9)],
        ];
        return baza.map(([id, email, rola, metoda, ostatnio, dolaczyl]) => {
          const s = policzStatystyki(kuponyOsoby(id), 'jak', 'wszystkie');
          return {
            id, ksywka: OSOBY_DEMO[id].ksywka, email, rola, metoda, aktywna: !blokady[id], limity: { odswiez: rola === 'admin' ? 0 : LIMIT_ODSWIEZ, zapis: LIMIT_ZAPIS },
            dolaczyl, ostatnio, kupony: OSOBY_DEMO[id].ile, bilans: Math.round(s.bilans * 100) / 100, skutecznosc: s.rozliczone ? s.wygrane / s.rozliczone : null,
          };
        });
      },
      async zablokuj(id, blokada) {
        await siec();
        blokady[id] = blokada;
      },
      async rozliczZdarzenie(klucz, wynik, uwagi) {
        await siec();
        rozliczenia.unshift({ czas: new Date().toISOString(), kto: pamiec.sesja?.ksywka ?? 'Admin', obiekt: 'zdarzenie', opis: klucz, z: 'otwarty', na: wynik === 'automat' ? 'automat' : wynik, uwagi: uwagi.trim() || null });
      },
      async rozliczKupon(id, wynik, uwagi) {
        await siec();
        const k = [...APKA.kupony, ...Object.keys(OSOBY_DEMO).flatMap(kuponyOsoby)].find((x) => x.id === id);
        if (!k) throw new BladBramki(T.kupony.zapis.brakKuponu, 404);
        rozliczenia.unshift({ czas: new Date().toISOString(), kto: pamiec.sesja?.ksywka ?? 'Admin', obiekt: 'kupon', opis: `Kupon ${id}, kurs ${kursTekst(k.kurs)}`, z: k.status, na: wynik, uwagi: uwagi.trim() || null });
        return wynik === 'automat' ? { ...k, statusReczny: null } : { ...k, status: wynik, statusReczny: wynik, uwagi: uwagi.trim() || null };
      },
      async rozliczenia() {
        await siec();
        return [...rozliczenia];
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
          { zrodlo: 'Oferta', dzis: 214, limitDzien: null, miesiac: 214, limitMiesiac: null },
          { zrodlo: 'football-data.co.uk', dzis: 0, limitDzien: null, miesiac: 68, limitMiesiac: null },
        ];
      },
      async reczne() {
        await siec();
        const godz = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
        return [
          { klucz: 'a', mecz: 'GKS Tychy – Chrobry Głogów', zdarzenie: 'Rożne: powyżej 8,5', kupony: 2, powod: 'Brak statystyki potrzebnej do rozliczenia.', start: godz(80), stan: 'reczne' },
          { klucz: 'b', mecz: 'Odra Opole – Ruch Chorzów', zdarzenie: 'Kartki: powyżej 4,5', kupony: 1, powod: 'Połowa wygranej albo połowa zwrotu: rozliczenie ręczne.', start: godz(30), stan: 'reczne' },
          { klucz: 'c', mecz: 'Slovan Liberec – Baník', zdarzenie: 'Strzały celne: powyżej 8,5', kupony: 3, powod: 'Brak rozliczenia automatycznego 72 h po starcie meczu.', start: godz(75), stan: 'zalegle' },
        ];
      },
      async zlecenia() {
        await siec();
        return [
          { id: 'z1', nazwa: 'Codzienny 2,5–3,5', przedzial: '2,5–3,5', okno: 'Mecze dnia', kiedy: 'Codziennie 5:00', aktywne: true, kupony: 30, bilans: 1.24 },
          { id: 'z2', nazwa: 'Codzienny 5–10', przedzial: '5–10', okno: 'Mecze dnia', kiedy: 'Codziennie 5:00', aktywne: true, kupony: 30, bilans: -6.8 },
          { id: 'z3', nazwa: 'Weekend 5–10', przedzial: '5–10', okno: 'Pt 18:00 – nd 23:59', kiedy: 'Piątek 12:00', aktywne: true, kupony: 4, bilans: 5.3 },
          { id: 'z4', nazwa: 'Dzienny 100+', przedzial: '100+', okno: 'Mecze dnia', kiedy: 'Codziennie 5:00', aktywne: false, kupony: 30, bilans: -30 },
        ];
      },
      async dziennik() {
        await siec();
        const t = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
        return [
          { czas: t(5), kto: 'Autor', akcja: 'logowanie', opis: 'Konto Google' },
          { czas: t(42), kto: 'Tomek', akcja: 'zapis', opis: 'Kupon 3,5–5, kurs 4,12' },
          { czas: t(65), kto: 'Tomek', akcja: 'odswiezenie', opis: 'Aktualizacja uruchomiona (2 z 3)' },
          { czas: t(190), kto: 'Kuba', akcja: 'odswiezenie', opis: 'Dane aktualne, bez zużycia limitu' },
          { czas: t(300), kto: 'Ola', akcja: 'konto', opis: 'nowe konto Google' },
          { czas: t(1440), kto: 'Kuba', akcja: 'logowanie', opis: 'Google' },
        ];
      },
    },
  };
}
