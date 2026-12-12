import { describe, expect, it } from 'vitest';
import type { PlikMeczu, Typ } from '../typy';
import { FILTRY_DOMYSLNE, type Filtry } from './filtry';
import { listaMeczu, SORT_DOMYSLNY, type SortMeczu } from './zdarzeniaMeczu';

const typ = (rynek: number, wybor: string, linia: number | null, p: number | null, k: number): Typ => ({
  rynek, wybor, linia, kurs: k, laczony: false, pewnosc: p, pokrycia: null,
  uczciwy: null, value: null, value_12: null, p_model: null, p_rynek: null, zwrot: 0, flagi: [], etykieta: '', opis: '',
});
const d = {
  mecz: { id: 'm1', liga: 'polska-1', start_utc: '2026-12-13T18:00:00Z', gospodarz: 'Cracovia', gosc: 'Lech', kursy_1x2: [3, 3.4, 2.2], pewnosci_1x2: [0.3, 0.27, 0.43] },
  rynki: {
    1: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: '1x2' },
    2: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: 'ou' },
    3: { stat: 'rozne', zakres: 'mecz', podmiot: 'suma', typ: 'ou' },
    4: { stat: 'kartki', zakres: 'mecz', podmiot: 'suma', typ: 'ou' },
    5: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: 'dokladny' },
  },
  typy: [
    typ(5, '3:6', null, 0.001, 300), // dokładny wynik: kurs 300, pewność ~0% (zgłoszenie autora)
    typ(3, 'pow', 7.5, 0.82, 1.4),
    typ(2, 'pow', 1.5, 0.9, 1.08), // kurs poniżej 1,15
    typ(1, '2', null, 0.43, 2.2),
    typ(4, 'pow', 3.5, 0.71, 1.6),
    typ(2, 'pow', 2.5, 0.58, 1.85),
    typ(3, 'pon', 12.5, null, 1.3), // bez pewności w modelu: poza listą
  ],
} as unknown as PlikMeczu;
const u = (z: Partial<Filtry> = {}): Filtry => ({ ...FILTRY_DOMYSLNE, ...z });
const sort = (s: SortMeczu) => listaMeczu(d, 'stat', u(), s);
const klucze = (x: ReturnType<typeof listaMeczu>) => x.typy.map((t) => `${t.rynek}:${t.wybor}:${t.linia ?? ''}`);

describe('lista zdarzeń meczu (jedna lista bez grup rynków)', () => {
  it('domyślnie wszystkie rynki w jednej liście po pewności malejąco, bez kursów poniżej 1,15', () => {
    expect(SORT_DOMYSLNY).toEqual({ sort: 'pewnosc', kierunek: 'malejaco' });
    const w = listaMeczu(d, 'stat', u());
    expect(klucze(w)).toEqual(['3:pow:7.5', '4:pow:3.5', '2:pow:2.5', '1:2:', '5:3:6:']);
    expect(w.typy.map((t) => t.pm)).toEqual([...w.typy.map((t) => t.pm)].sort((a, b) => b - a));
    expect(w.typy.every((t) => t.kurs >= 1.15)).toBe(true);
    expect(w.wszystkich).toBe(6);
  });
  it('dokładny wynik z kursem 300 i pewnością ~0% nie ląduje na górze domyślnej listy', () => {
    expect(listaMeczu(d, 'stat', u()).typy.at(-1)!.kurs).toBe(300);
  });
  it('liczniki grup na chipy, a filtr rynków zawęża tę samą listę (kilka grup naraz)', () => {
    const w = listaMeczu(d, 'stat', u());
    expect(w.wGrupach).toEqual({ wynik: 2, gole: 1, rozne: 1, kartki: 1 });
    expect(klucze(listaMeczu(d, 'stat', u({ grupy: ['gole'] })))).toEqual(['2:pow:2.5']);
    expect(klucze(listaMeczu(d, 'stat', u({ grupy: ['rozne', 'kartki'] })))).toEqual(['3:pow:7.5', '4:pow:3.5']);
  });
  it('min. kurs, pewność i value jak na Pokryciach; liczniki grup liczą to, co przeszło', () => {
    const w = listaMeczu(d, 'stat', u({ minKurs: 1.05 }));
    expect(klucze(w)[0]).toBe('2:pow:1.5');
    expect(w.wGrupach.gole).toBe(2);
    expect(klucze(listaMeczu(d, 'stat', u({ minPewnosc: 0.7 })))).toEqual(['3:pow:7.5', '4:pow:3.5']);
    expect(listaMeczu(d, 'stat', u({ tylkoValue: true })).typy.every((t) => t.value > 0)).toBe(true);
  });
  it('okres i ligi nie dotyczą jednego meczu, a szukajka szuka w zdarzeniu', () => {
    expect(listaMeczu(d, 'stat', u({ okno: 'dzis', ligi: ['inna'] })).typy).toHaveLength(5);
    const nazwa = listaMeczu(d, 'stat', u()).typy[0]!.nazwa;
    expect(listaMeczu(d, 'stat', u(), SORT_DOMYSLNY, nazwa).typy[0]!.nazwa).toBe(nazwa);
    expect(listaMeczu(d, 'stat', u(), SORT_DOMYSLNY, 'niematakiego').typy).toEqual([]);
  });
  it('sortowanie po kolumnach w obu kierunkach (jak na Pokryciach)', () => {
    expect(sort({ sort: 'kurs', kierunek: 'malejaco' }).typy.map((t) => t.kurs)).toEqual([300, 2.2, 1.85, 1.6, 1.4]);
    expect(sort({ sort: 'kurs', kierunek: 'rosnaco' }).typy.map((t) => t.kurs)).toEqual([1.4, 1.6, 1.85, 2.2, 300]);
    expect(sort({ sort: 'pewnosc', kierunek: 'rosnaco' }).typy[0]!.kurs).toBe(300);
  });
  it('nazwy zdarzeń jak na ekranie i value bez podatku', () => {
    const t = listaMeczu(d, 'stat', u()).typy[0]!;
    expect(t.nazwa.length).toBeGreaterThan(0);
    expect(t.value).toBeCloseTo(0.82 * 1.4 - 1);
  });
});
