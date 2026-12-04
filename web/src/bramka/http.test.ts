import { beforeEach, describe, expect, it, vi } from 'vitest';
import { utworzHttp } from './http';

const URL_B = 'https://bramka.test';
let pamiec: Record<string, string>;
let odpowiedzi: Record<string, { status?: number; body: unknown }>;
let wyslane: { url: string; auth: string | null }[];

beforeEach(() => {
  pamiec = {};
  wyslane = [];
  odpowiedzi = {};
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => pamiec[k] ?? null,
    setItem: (k: string, v: string) => (pamiec[k] = v),
    removeItem: (k: string) => delete pamiec[k],
  });
  vi.stubGlobal('fetch', async (url: string, o: RequestInit) => {
    const sciezka = url.replace(URL_B, '').split('?')[0];
    wyslane.push({ url, auth: (o.headers as Record<string, string>).Authorization ?? null });
    const r = odpowiedzi[`${o.method} ${sciezka}`] ?? { status: 404, body: { blad: 'nie_ma', komunikat: 'Nie znaleziono.' } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  });
});

const LIMITY = { odswiezenie: { limit: 3, zuzyte: 1, zostalo: 2 }, kupon: { limit: 30, zuzyte: 0, zostalo: 30 } };

describe('adapter prawdziwej bramki', () => {
  it('logowanie kodem: /kod/sprawdz z kodem jako Bearer, kod zapamiętany', async () => {
    odpowiedzi['POST /kod/sprawdz'] = { body: { ok: true, osoba: { nazwa: 'Tomek', rola: 'gracz' }, limity: LIMITY } };
    const b = utworzHttp(URL_B, undefined);
    const w = await b.zalogujKodem(' tomek-7k2q9m ');
    expect(w).toEqual({ status: 'ok', uzytkownik: { ksywka: 'Tomek', rola: 'uzytkownik', metoda: 'kod', limity: { odswiez: { uzyte: 1, limit: 3 }, zapis: { uzyte: 0, limit: 30 } } } });
    expect(wyslane[0].auth).toBe('Bearer TOMEK-7K2Q9M');
    odpowiedzi['GET /auth/ja'] = { body: { ok: true, osoba: { nazwa: 'Tomek', rola: 'gracz' }, limity: LIMITY } };
    expect((await b.ja())?.ksywka).toBe('Tomek');
    expect(wyslane[1].auth).toBe('Bearer TOMEK-7K2Q9M');
  });

  it('zły kod: komunikat o nieprawidłowym kodzie, nic nie zapamiętane', async () => {
    odpowiedzi['POST /kod/sprawdz'] = { status: 401, body: { blad: 'zly_kod', komunikat: 'Nieprawidłowy kod.' } };
    const w = await utworzHttp(URL_B, undefined).zalogujKodem('X-AAAA');
    expect(w.status).toBe('blad');
    expect(pamiec['bb.token']).toBeUndefined();
  });

  it('wygasła sesja: /auth/ja 401 czyści token', async () => {
    pamiec['bb.token'] = 'bb_s_stary';
    odpowiedzi['GET /auth/ja'] = { status: 401, body: { blad: 'sesja', komunikat: 'Sesja wygasła.' } };
    expect(await utworzHttp(URL_B, undefined).ja()).toBeNull();
    expect(pamiec['bb.token']).toBeUndefined();
  });

  it('/stan: podpowiedź bramki, „automat” jako aktualizacja automatyczna', async () => {
    odpowiedzi['GET /stan'] = {
      body: {
        dane: { utc: '2026-12-02T05:16:00Z', zrodlo: 'swiezosc.json' },
        ostatnie_odswiezenie: { czas: '2026-12-02T05:16:00Z', godzina: '06:16', minut_temu: 30, kto: 'automat' },
        podpowiedz: { ocena: 'mozna', kod: 'mozliwe', tekst: 'Zalecany termin: po 19:30.', powody: [], powody_kody: [], warto_po_godzina: '19:30', w_toku: false },
      },
    };
    const s = await utworzHttp(URL_B, undefined).stan();
    expect(s.ostatnie).toEqual({ czas_utc: '2026-12-02T05:16:00Z', kto: null });
    expect(s.podpowiedz).toMatchObject({ werdykt: 'mozna', zuzyjeLimit: true, kiedy: { godzina: '19:30' } });
    expect(s.podpowiedz.powody).toEqual(['Zalecany termin: po 19:30.']);
  });

  it('/odswiez: komunikat bramki pokazywany wprost', async () => {
    pamiec['bb.token'] = 'bb_s_abc';
    odpowiedzi['POST /odswiez'] = { body: { wynik: 'swieze', kod: 'dane_aktualne', komunikat: 'Dane są aktualne.' } };
    expect(await utworzHttp(URL_B, undefined).odswiez()).toEqual({ uruchomiono: false, zuzytoLimit: false, komunikat: 'Dane są aktualne.' });
  });

  it('statystyki i kupony tłumaczone na kształt strony', async () => {
    pamiec['bb.token'] = 'bb_s_abc';
    odpowiedzi['GET /statystyki'] = { body: { kupony: { kupony: 4, rozliczone: 3, wygrane: 1, stawki: 3, bilans: -0.36, roi: -0.12 }, zdarzenia: { wygrane: 5, przegrane: 3 }, serie: { najdluzsza_wygranych: 1, najdluzsza_przegranych: 2 }, bilans_w_czasie: [{ dzien: '2026-11-20', bilans: 1.64 }], przedzialy: [{ przedzial: '2,5–3,5', kupony: 4, skutecznosc: 0.33, bilans: -0.36, roi: -0.12 }], rynki: [{ kategoria: 'rozne', zdarzenia: 8, skutecznosc: 0.62 }], kalibracja: [{ od: 0.7, do: 0.8, zdarzenia: 8, deklarowana: 0.75, faktyczna: 0.62 }] } };
    const s = await utworzHttp(URL_B, undefined).statystyki('moje', 'jak', 'zagrane');
    expect(s).toMatchObject({ kupony: 4, zdarzenia: { trafione: 5, rozliczone: 8 }, serie: { wygranych: 1, przegranych: 2 }, kalibracja: [{ pewnosc: 0.75, skutecznosc: 0.62, n: 8 }] });
    odpowiedzi['GET /kupony'] = { body: { kupony: [{ id: 7, kto: 'Tomek', przedzial: '2,5–3,5', utworzono: '2026-11-20T10:00:00Z', kurs: 3, stawka_j: 1, podatek: 0.12, zagrany: true, status: 'wygrany', zdarzenia: [{ mecz: 'A – B', rynek: 'Rożne: powyżej 8,5', kurs: 1.7, pewnosc: 0.7, wynik: 'wygrane' }] }] } };
    const k = await utworzHttp(URL_B, undefined).kupony('moje');
    expect(k[0]).toMatchObject({ id: '7', status: 'wygrany', zdarzenia: [{ status: 'wygrany', nazwa: 'Rożne: powyżej 8,5' }] });
    expect(k[0].wyplata).toBeCloseTo(2.64);
  });

  describe('logowanie Google: oficjalny przycisk GIS', () => {
    function atrapaGis() {
      const g = { init: null as null | Record<string, unknown>, przycisk: null as null | Record<string, unknown>, cb: null as null | ((r: { credential?: string }) => void) };
      vi.stubGlobal('window', {
        google: {
          accounts: {
            id: {
              initialize: (o: Record<string, unknown>) => ((g.init = o), (g.cb = o.callback as typeof g.cb)),
              renderButton: (_el: unknown, o: Record<string, unknown>) => (g.przycisk = o),
            },
          },
        },
      });
      return g;
    }
    const kontener = () => ({ replaceChildren: () => undefined }) as unknown as HTMLElement;

    it('renderuje przycisk (filled_black, signin_with, pl, szerokość 200–400), credential idzie do /auth/google', async () => {
      const g = atrapaGis();
      odpowiedzi['POST /auth/google'] = { body: { token: 'bb_s_abc', osoba: { nazwa: 'Autor', rola: 'admin' }, limity: LIMITY } };
      const b = utworzHttp(URL_B, 'id-klienta.apps.googleusercontent.com');
      let otrzymany = '';
      await b.przyciskGoogle!(kontener(), 358, (c) => (otrzymany = c));
      expect(g.init).toMatchObject({ client_id: 'id-klienta.apps.googleusercontent.com', ux_mode: 'popup' });
      expect(g.przycisk).toMatchObject({ theme: 'filled_black', text: 'signin_with', locale: 'pl', width: 358 });
      g.cb!({ credential: 'jwt.z.google' });
      expect(otrzymany).toBe('jwt.z.google');
      const w = await b.zalogujGoogle(otrzymany);
      expect(w).toMatchObject({ status: 'ok', uzytkownik: { ksywka: 'Autor', rola: 'admin', metoda: 'google' } });
      expect(pamiec['bb.token']).toBe('bb_s_abc');
    });

    it('szerokość przycisku przycięta do zakresu GIS', async () => {
      const g = atrapaGis();
      const b = utworzHttp(URL_B, 'id');
      await b.przyciskGoogle!(kontener(), 120, () => undefined);
      expect(g.przycisk!.width).toBe(200);
      await b.przyciskGoogle!(kontener(), 900, () => undefined);
      expect(g.przycisk!.width).toBe(400);
    });

    it('brak GOOGLE_CLIENT_ID: przycisk zgłasza błąd, logowanie zwraca komunikat', async () => {
      atrapaGis();
      const b = utworzHttp(URL_B, undefined);
      await expect(b.przyciskGoogle!(kontener(), 300, () => undefined)).rejects.toThrow('niedostępne');
      expect((await b.zalogujGoogle('x')).status).toBe('blad');
    });

    it('skrypt GIS się nie wczytał: komunikat błędu', async () => {
      const skrypty: { onerror?: () => void }[] = [];
      vi.stubGlobal('window', {});
      vi.stubGlobal('document', { createElement: () => ({}), head: { appendChild: (s: { onerror?: () => void }) => (skrypty.push(s), setTimeout(() => s.onerror?.(), 0)) } });
      const b = utworzHttp(URL_B, 'id');
      await expect(b.przyciskGoogle!(kontener(), 300, () => undefined)).rejects.toThrow('Nie udało się połączyć z Google');
      expect(skrypty).toHaveLength(1);
    });
  });
});
