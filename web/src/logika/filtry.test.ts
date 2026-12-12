import { describe, expect, it } from 'vitest';
import { doSzukania, filtrujTypy, ileZmienionych, zawezaZdarzenia, kierunekPoczatkowy, naprawFiltry, valueTypu, valueZTypu, FILTRY_DOMYSLNE, type Filtry } from './filtry';
import type { Indeks, TypWIndeksie } from '../typy';

const teraz = new Date('2026-12-01T17:00:00Z'); // 18:00 PL
const mecz = (id: string, start: string, liga = 'polska-1') => ({
  id, liga, start_utc: start, gospodarz: 'G' + id, gosc: 'A' + id, kursy_1x2: [2, 3, 4] as [number, number, number],
  pinnacle: false, historia: { g: 10, a: 10, h2h: 1 }, staty_ligi: 'football-data',
});
const typ = (m: string, rynek: number, p: number | null, k: number): TypWIndeksie => ({
  mecz: m, rynek, wybor: 'pow', linia: 8.5, kurs: k, laczony: false, pewnosc: p, pokrycia: null,
  uczciwy: null, value: null, value_12: null, p_model: null, p_rynek: null, zwrot: 0, flagi: [], etykieta: '', opis: '',
});
const ind = {
  rynki: {
    1: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: '1x2' },
    2: { stat: 'rozne', zakres: 'mecz', podmiot: 'suma', typ: 'ou' },
    3: { stat: 'kartki', zakres: 'mecz', podmiot: 'suma', typ: 'ou' },
  },
  mecze: [
    mecz('a', '2026-12-01T16:30:00Z'), // już trwa
    mecz('b', '2026-12-01T20:00:00Z'), // dziś 21:00
    mecz('c', '2026-12-02T12:00:00Z', 'anglia-1'), // jutro, < 24 h
    mecz('d', '2026-12-03T18:00:00Z'), // > 24 h
  ],
  typy: [typ('a', 2, 0.9, 1.3), typ('b', 2, 0.8, 1.5), typ('b', 3, 0.6, 1.9), typ('c', 1, 0.7, 1.6), typ('d', 2, 0.95, 1.2), typ('b', 1, null, 2)],
} as unknown as Indeks;
const f = (zm: Partial<Filtry>) => ({ ...FILTRY_DOMYSLNE, ...zm });

describe('filtry typów', () => {
  it('domyślnie 72 h, bez rozpoczętych i bez typów bez pewności, sort po pewności', () => {
    const w = filtrujTypy(ind, f({}), 0.12, teraz).map((t) => `${t.mecz}${t.rynek}`);
    expect(w).toEqual(['d2', 'b2', 'c1', 'b3']);
  });
  it('okno czasu: dziś i 24 h', () => {
    expect(filtrujTypy(ind, f({ okno: 'dzis' }), 0, teraz).map((t) => t.mecz)).toEqual(['b', 'b']);
    expect(filtrujTypy(ind, f({ okno: '24h' }), 0, teraz).map((t) => t.mecz)).toEqual(['b', 'c', 'b']);
  });
  it('ligi, grupy rynków, min. pewność', () => {
    expect(filtrujTypy(ind, f({ ligi: ['anglia-1'] }), 0, teraz).map((t) => t.mecz)).toEqual(['c']);
    expect(filtrujTypy(ind, f({ grupy: ['kartki'] }), 0, teraz).map((t) => t.rynek)).toEqual([3]);
    expect(filtrujTypy(ind, f({ minPewnosc: 0.75 }), 0, teraz).map((t) => t.mecz)).toEqual(['d', 'b']);
  });
  it('value z modelu ma pierwszeństwo przed wyliczonym', () => {
    expect(valueZTypu({ pewnosc: 0.5, kurs: 2, value: 0.05, value_12: -0.1 }, 0.12)).toBe(-0.1);
    expect(valueZTypu({ pewnosc: 0.5, kurs: 2, value: 0.05, value_12: -0.1 }, 0)).toBe(0.05);
    expect(valueZTypu({ pewnosc: 0.5, kurs: 2 }, 0)).toBeCloseTo(0);
    expect(valueZTypu({ pewnosc: null, kurs: 2 }, 0)).toBeNull();
  });
  it('value z podatkiem i filtr tylko value', () => {
    expect(valueTypu(0.9, 1.25, 0)).toBeCloseTo(0.125);
    expect(valueTypu(0.9, 1.25, 0.12)).toBeCloseTo(-0.01);
    // d2 i b3: × 1,14 → +14% bez podatku, +0,3% z 12%; c1: 1,12 × 0,88 < 1
    expect(filtrujTypy(ind, f({ tylkoValue: true }), 0, teraz).map((t) => `${t.mecz}${t.rynek}`)).toEqual(['d2', 'b2', 'c1', 'b3']);
    expect(filtrujTypy(ind, f({ tylkoValue: true }), 0.12, teraz).map((t) => `${t.mecz}${t.rynek}`)).toEqual(['d2', 'b2', 'b3']);
  });
  it('zdarzenia z flagą „podejrzane” na końcu rankingu, ale widoczne', () => {
    const z = { ...ind, typy: [{ ...typ('b', 2, 0.99, 2.6), flagi: ['podejrzane'] }, typ('b', 3, 0.6, 1.9)] } as unknown as Indeks;
    expect(filtrujTypy(z, f({}), 0, teraz).map((t) => t.pewnosc)).toEqual([0.6, 0.99]);
    expect(filtrujTypy(z, f({ sort: 'value' }), 0, teraz).map((t) => t.pewnosc)).toEqual([0.6, 0.99]);
  });
  it('sortowanie po value i po starcie, w obie strony', () => {
    expect(filtrujTypy(ind, f({ sort: 'value' }), 0, teraz).map((t) => `${t.mecz}${t.rynek}`)[0]).toBe('b2');
    expect(filtrujTypy(ind, f({ sort: 'start', kierunek: 'rosnaco' }), 0, teraz).map((t) => t.mecz)).toEqual(['b', 'b', 'c', 'd']);
    expect(filtrujTypy(ind, f({ sort: 'start', kierunek: 'malejaco' }), 0, teraz).map((t) => t.mecz)).toEqual(['d', 'c', 'b', 'b']);
    expect(filtrujTypy(ind, f({ sort: 'kurs', kierunek: 'malejaco' }), 0, teraz).map((t) => t.kurs)).toEqual([1.9, 1.6, 1.5, 1.2]);
    expect(filtrujTypy(ind, f({ sort: 'kurs', kierunek: 'rosnaco' }), 0, teraz).map((t) => t.kurs)).toEqual([1.2, 1.5, 1.6, 1.9]);
    expect(filtrujTypy(ind, f({ sort: 'pewnosc', kierunek: 'rosnaco' }), 0, teraz).map((t) => t.pewnosc)).toEqual([0.6, 0.7, 0.8, 0.95]);
  });
  it('kierunek początkowy i pamięć: liczby malejąco, start i zdarzenie rosnąco; zły kierunek naprawiany', () => {
    expect(kierunekPoczatkowy('value')).toBe('malejaco');
    expect(kierunekPoczatkowy('f5')).toBe('malejaco');
    expect(kierunekPoczatkowy('start')).toBe('rosnaco');
    expect(kierunekPoczatkowy('zdarzenie')).toBe('rosnaco');
    expect(naprawFiltry({ sort: 'kurs', kierunek: 'rosnaco' })).toMatchObject({ sort: 'kurs', kierunek: 'rosnaco' });
    expect(naprawFiltry({ sort: 'zdarzenie', kierunek: 'bokiem' })).toMatchObject({ sort: 'zdarzenie', kierunek: 'rosnaco' });
    expect(naprawFiltry({ sort: 'srednia' })).toMatchObject({ sort: 'pewnosc', kierunek: 'malejaco' }); // sort usuniętej kolumny
  });
  it('sort po zdarzeniu alfabetycznie, po oknie pokryć: brak meczów w oknie na końcu w obu kierunkach', () => {
    const z = { ...ind, typy: [
      { ...typ('b', 2, 0.8, 1.5), etykieta: 'Żółte kartki', pokrycia_okna: [3, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { ...typ('b', 3, 0.6, 1.9), etykieta: 'Arminia: gole', pokrycia_okna: null },
      { ...typ('c', 1, 0.7, 1.6), etykieta: 'Łódź: rożne', pokrycia_okna: [5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    ] } as unknown as Indeks;
    const nazwy = (zm: Partial<Filtry>) => filtrujTypy(z, f(zm), 0, teraz).map((t) => t.nazwa);
    expect(nazwy({ sort: 'zdarzenie', kierunek: 'rosnaco' })).toEqual(['Arminia: gole', 'Łódź: rożne', 'Żółte kartki']);
    expect(nazwy({ sort: 'zdarzenie', kierunek: 'malejaco' })).toEqual(['Żółte kartki', 'Łódź: rożne', 'Arminia: gole']);
    expect(nazwy({ sort: 'f5', kierunek: 'malejaco' })).toEqual(['Łódź: rożne', 'Żółte kartki', 'Arminia: gole']);
    expect(nazwy({ sort: 'f5', kierunek: 'rosnaco' })).toEqual(['Żółte kartki', 'Łódź: rożne', 'Arminia: gole']);
  });
  it('wyszukiwarka: drużyny, zdarzenie i liga, bez wielkości liter i polskich znaków, razem z filtrami', () => {
    const z = { ...ind, ligi: { 'polska-1': { nazwa: 'Polska – Ekstraklasa' }, 'anglia-1': { nazwa: 'Anglia – Premier League' } },
      mecze: ind.mecze.map((m) => (m.id === 'b' ? { ...m, gospodarz: 'Górnik Łęczna', gosc: 'Śląsk Wrocław' } : m)),
      typy: [{ ...typ('b', 2, 0.8, 1.5), etykieta: 'Rożne: powyżej 8,5' }, { ...typ('c', 1, 0.7, 1.6), etykieta: 'Żółte kartki' }] } as unknown as Indeks;
    const szukaj = (q: string, zm: Partial<Filtry> = {}) => filtrujTypy(z, f(zm), 0, teraz, 'stat', q).map((t) => t.mecz);
    expect(szukaj('')).toEqual(['b', 'c']);
    expect(szukaj('LECZNA')).toEqual(['b']);
    expect(szukaj('slask wroc')).toEqual(['b']);
    expect(szukaj('rozne')).toEqual(['b']);
    expect(szukaj('zolte')).toEqual(['c']);
    expect(szukaj('premier')).toEqual(['c']);
    expect(szukaj('ekstraklasa', { okno: '24h' })).toEqual(['b']);
    expect(szukaj('premier', { minKurs: 1.7 })).toEqual([]);
    expect(szukaj('barcelona')).toEqual([]);
    expect(doSzukania('  Łódź  Śródmieście ')).toBe('lodz srodmiescie');
  });
  it('Model pokryć: pewność i value z pól pokryć, bez pewności pokryć lub historii obu drużyn poza listą, 100% przycięte do 99%', () => {
    const okna = (f10: [number, number]) => [4, 5, ...f10, 4, 5, 8, 10, 0, 0, 7, 10];
    const hist = [0, 5, 8, 10, 4, 5, 0, 5, 7, 10, 3, 5, 0, 0]; // historia obu drużyn: 10 i 10 meczów
    const z = {
      ...ind,
      typy: [
        { ...typ('b', 2, 0.9, 1.5), pewnosc_pokrycia: 0.7, value_pokrycia: 0.05, value_12_pokrycia: -0.076, pokrycia_okna: okna([6, 10]), pokrycia: hist },
        { ...typ('b', 3, 0.6, 1.4), pewnosc_pokrycia: 1, value_pokrycia: 0.4, pokrycia_okna: okna([10, 10]), pokrycia: hist },
        { ...typ('c', 1, 0.95, 1.2) }, // bez Modelu pokryć
        { ...typ('c', 2, null, 1.8), pewnosc_pokrycia: 0.8, value_pokrycia: 0.44, pokrycia_okna: okna([8, 10]), pokrycia: hist },
        { ...typ('c', 3, 0.7, 3), pewnosc_pokrycia: 1, pokrycia_okna: [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0], pokrycia: [0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0] }, // za mało historii
      ],
    } as unknown as Indeks;
    const w = filtrujTypy(z, f({}), 0, teraz, 'pokrycia');
    expect(w.map((t) => `${t.mecz}${t.rynek}`)).toEqual(['b3', 'c2', 'b2']);
    expect(w[0]!.pm).toBe(0.99);
    expect(w[0]!.value).toBeCloseTo(0.99 * 1.4 - 1);
    expect(w[2]!.value).toBe(0.05);
    expect(filtrujTypy(z, f({}), 0.12, teraz, 'pokrycia')[2]!.value).toBe(-0.076);
    // statystyczny bez zmian: typ bez pewności statystycznej poza listą
    expect(filtrujTypy(z, f({}), 0, teraz).map((t) => `${t.mecz}${t.rynek}`)).toEqual(['c1', 'b2', 'c3', 'b3']);
    // sortowanie po oknie Forma 10 (malejąco), typ bez okien na końcu
    expect(filtrujTypy(z, f({ sort: 'f10' }), 0, teraz).map((t) => `${t.mecz}${t.rynek}`)).toEqual(['b3', 'c3', 'b2', 'c1']); // 10/10 przed 1/1: przy równym udziale wyżej większa próba
  });

  it('min. kurs: domyślnie 1,15, próg włącznie, błędny wpis nie chowa listy; pamięć przeglądarki naprawiana, zapisane ręcznie 1,10 zostaje', () => {
    expect(FILTRY_DOMYSLNE.minKurs).toBe(1.15);
    const ind = { mecze: [{ id: 'm', liga: 'l', start_utc: '2026-12-05T15:00:00Z' }], rynki: {}, typy: [1.05, 1.1, 1.2, 1.5].map((kurs, i) => ({ mecz: 'm', rynek: 'r', wybor: String(i), kurs, pewnosc: 0.8 })) } as unknown as Indeks;
    const teraz = new Date('2026-12-05T10:00:00Z');
    const kursy = (zm: Partial<Filtry>) => filtrujTypy(ind, f(zm), 0, teraz).map((t) => t.kurs).sort();
    expect(kursy({})).toEqual([1.2, 1.5]);
    expect(kursy({ minKurs: 1.1 })).toEqual([1.1, 1.2, 1.5]);
    expect(kursy({ minKurs: 1.3 })).toEqual([1.5]);
    expect(kursy({ minKurs: NaN })).toEqual([1.05, 1.1, 1.2, 1.5]);
    expect(naprawFiltry({ minKurs: null, sort: 'zle', okno: '24h' })).toMatchObject({ minKurs: 1.15, sort: 'pewnosc', okno: '24h' });
    expect(naprawFiltry({ minKurs: 1.1, wersja: 2 }).minKurs).toBe(1.1);
    expect(naprawFiltry(null)).toEqual(FILTRY_DOMYSLNE);
  });
});

describe('min. kurs Typów: nowy domyślny 1,15 także u tych, którzy niczego nie ustawiali (2026-12-11)', () => {
  it('stary zapis bez wersji z dawnym domyślnym 1,20 albo 1,10 → 1,15; ręczny inny próg zostaje; nowy zapis z 1,20 zostaje', async () => {
    const { naprawFiltry, FILTRY_DOMYSLNE } = await import('./filtry');
    expect(FILTRY_DOMYSLNE.minKurs).toBe(1.15);
    expect(naprawFiltry({ minKurs: 1.2 }).minKurs).toBe(1.15);
    expect(naprawFiltry({ minKurs: 1.1 }).minKurs).toBe(1.15);
    expect(naprawFiltry({ minKurs: 1.3 }).minKurs).toBe(1.3);
    expect(naprawFiltry({ minKurs: 1.2, wersja: 2 }).minKurs).toBe(1.2);
    expect(naprawFiltry({}).wersja).toBe(2);
  });
});

describe('wspólny pasek filtrów', () => {
  it('licznik zmienionych filtrów; sortowanie to nie filtr; ekran bez okresu i lig ich nie liczy', () => {
    expect(ileZmienionych(f({}))).toBe(0);
    expect(ileZmienionych(f({ sort: 'kurs', kierunek: 'rosnaco' }))).toBe(0);
    const z = f({ okno: 'dzis', ligi: ['polska-1'], minPewnosc: 0.7, grupy: ['gole'], tylkoValue: true, minKurs: 1.5 });
    expect(ileZmienionych(z)).toBe(6);
    expect(ileZmienionych(z, { okno: false, ligi: false })).toBe(4);
  });
  it('okres i liga nie zawężają zdarzeń, niższy min. kurs też nie', () => {
    expect(zawezaZdarzenia(f({ okno: 'dzis', ligi: ['polska-1'], minKurs: 1.05 }))).toBe(false);
    expect(zawezaZdarzenia(f({ minKurs: 1.3 }))).toBe(true);
    expect(zawezaZdarzenia(f({ tylkoValue: true }))).toBe(true);
  });
  it('„wszystkie” z pamięci przechodzi tylko tam, gdzie jest dozwolone', () => {
    expect(naprawFiltry({ ...FILTRY_DOMYSLNE, okno: 'wszystkie' }).okno).toBe('72h');
    expect(naprawFiltry({ ...FILTRY_DOMYSLNE, okno: 'wszystkie' }, ['dzis', '24h', '72h', 'wszystkie']).okno).toBe('wszystkie');
  });
});
