import { afterEach, describe, expect, it } from 'vitest';
import type { Filtr, WejscieK } from '../../../kupony/kupony.ts';
import { BLEDY, licz, ustawWorkerDoTestow } from './klient';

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
});
