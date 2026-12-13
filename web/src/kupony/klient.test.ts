import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Filtr, WejscieK } from '../../../kupony/kupony.ts';
import { BLEDY, licz, liczSprawdzone, ustawWorkerDoTestow } from './klient';

// Atrapa Workera: zapisuje wiadomości, odpowiada na żądanie testu.
class Atrapa {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  wiadomosci: { typ: string; nr?: number }[] = [];
  zamkniety = false;
  postMessage(m: { typ: string; nr?: number }) {
    this.wiadomosci.push(m);
  }
  terminate() {
    this.zamkniety = true;
  }
  odpowiedz(nr: number, wynik: unknown = { kupony: [] }) {
    this.onmessage?.({ data: { nr, wynik } } as MessageEvent);
  }
  blad(message = '') {
    this.onerror?.({ message, preventDefault() {} } as ErrorEvent);
  }
  get ostatniNr() {
    return [...this.wiadomosci].reverse().find((m) => m.typ === 'licz')!.nr!;
  }
}

const WE = { format: 1, wygenerowano: null, rynki: {}, symulator: null, mecze: [], zdarzenia: [] } as WejscieK;
const F = { od: 2.5, do: 3.5, okno: { od: '', do: '' } } as Filtr;
const T = new Date('2026-12-03T19:40:00Z');

describe('klient Workera kuponów: każde zapytanie kończy się wynikiem albo błędem', () => {
  let workery: Atrapa[] = [];
  const ustaw = (czas?: number) => {
    workery = [];
    ustawWorkerDoTestow(() => {
      const w = new Atrapa();
      workery.push(w);
      return w as unknown as Worker;
    }, czas);
  };
  afterEach(() => ustaw());

  it('wynik Workera trafia do ekranu, dane wysyłane raz', async () => {
    ustaw();
    const p = licz(WE, F, T);
    workery[0]!.odpowiedz(workery[0]!.ostatniNr);
    await expect(p).resolves.toEqual({ kupony: [] });
    const p2 = licz(WE, F, T);
    workery[0]!.odpowiedz(workery[0]!.ostatniNr);
    await p2;
    expect(workery[0]!.wiadomosci.filter((m) => m.typ === 'dane')).toHaveLength(1);
  });

  it('plik Workera się nie wczytał (stara wersja strony z pamięci przeglądarki): błąd, następne zapytanie od nowa', async () => {
    ustaw();
    const p = licz(WE, F, T);
    workery[0]!.blad();
    await expect(p).rejects.toThrow(BLEDY.start);
    expect(workery[0]!.zamkniety).toBe(true);
    const p2 = licz(WE, F, T);
    expect(workery).toHaveLength(2);
    expect(workery[1]!.wiadomosci[0]!.typ).toBe('dane');
    workery[1]!.odpowiedz(workery[1]!.ostatniNr);
    await expect(p2).resolves.toBeTruthy();
  });

  it('Worker milczy: po limicie czasu błąd zamiast wiecznego wczytywania', async () => {
    ustaw(30);
    const p = licz(WE, F, T);
    await expect(p).rejects.toThrow(BLEDY.czas);
    expect(workery[0]!.zamkniety).toBe(true);
  });

  it('nowsze zapytanie zastępuje starsze (starsze kończy się null, nie wisi)', async () => {
    ustaw();
    const p1 = licz(WE, F, T);
    const p2 = licz(WE, F, T);
    await expect(p1).resolves.toBeNull();
    workery[0]!.odpowiedz(workery[0]!.ostatniNr);
    await expect(p2).resolves.toBeTruthy();
  });

  describe('kupony ze sprawdzonym kursem BetBuildera', () => {
    const chwila = () => new Promise((ok) => setTimeout(ok, 0));
    const z = (rynek: number) => ({ rynek, wybor: 'tak', linia: null });
    const wynik = (...rynki: number[]) => ({ kupony: [{ mecze: [{ id: 'm1', betbuilder: true, zdarzenia: rynki.map(z) }] }] });
    const zrodlo = (kurs = 2) => ({ znane: () => new Map(), sprawdz: vi.fn(async (g: { klucz: string }[]) => new Map(g.map((x) => [x.klucz, { kurs }]))) });

    it('sprawdza grupy z wyniku i liczy jeszcze raz z prawdziwymi kursami', async () => {
      ustaw();
      const zr = zrodlo();
      const p = liczSprawdzone(WE, F, T, zr);
      workery[0]!.odpowiedz(workery[0]!.ostatniNr, wynik(1, 2));
      await chwila();
      const ost = workery[0]!.wiadomosci.at(-1) as unknown as { kursy: Map<string, unknown> };
      expect([...ost.kursy]).toEqual([['m1#1|tak|&2|tak|', { kurs: 2 }]]);
      workery[0]!.odpowiedz(workery[0]!.ostatniNr, wynik(1, 2));
      await expect(p).resolves.toEqual(wynik(1, 2));
      expect(zr.sprawdz).toHaveBeenCalledTimes(1);
    });

    it('nowszy filtr: starsze wywołanie kończy się null i nie anuluje nowego', async () => {
      ustaw();
      let pusc!: () => void;
      const wolne = { znane: () => new Map(), sprawdz: () => new Promise<Map<string, { kurs: number }>>((ok) => (pusc = () => ok(new Map([['m1#1|tak|&2|tak|', { kurs: 2 }]])))) };
      const stare = liczSprawdzone(WE, F, T, wolne);
      workery[0]!.odpowiedz(workery[0]!.ostatniNr, wynik(1, 2));
      await chwila();
      const nowe = liczSprawdzone(WE, F, T, zrodlo());
      const nr = workery[0]!.ostatniNr;
      pusc();
      await expect(stare).resolves.toBeNull();
      expect(workery[0]!.ostatniNr).toBe(nr);
      workery[0]!.odpowiedz(nr, { kupony: [] });
      await expect(nowe).resolves.toEqual({ kupony: [] });
    });

    it('po limicie czasu nie zaczyna sprawdzania: kupony z kursem orientacyjnym', async () => {
      ustaw();
      const zr = zrodlo();
      const p = liczSprawdzone(WE, F, T, zr, -1);
      workery[0]!.odpowiedz(workery[0]!.ostatniNr, wynik(1, 2));
      await expect(p).resolves.toEqual(wynik(1, 2));
      expect(zr.sprawdz).not.toHaveBeenCalled();
    });
  });
});
