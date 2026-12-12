import { describe, expect, it } from 'vitest';
import type { StatystykaMeczu, WierszFormy } from '../typy';
import { ODNIESIENIA, dostepneOdniesienia, pokrycieSredniej, pokrywa, slupkiDruzyny, sredniaLigi, sredniaStatystyki, sredniaWykresu, type Srednia } from './srednie';

const st = (n: number): StatystykaMeczu => ({
  g: { za: 5.5, przeciw: 4.2, za_dom: 6.2, n: 10, n_dom: 5 },
  a: { za: 3.9, przeciw: 4.8, za_wyj: 3.4, n: 9, n_wyj: 4 },
  liga: { gospodarz: 5.31, gosc: 4.47, n },
});
const w = (data: string, rozne: unknown): WierszFormy => ({ data, rywal: 'R', dom: true, rozne }) as unknown as WierszFormy;
const s5 = (wartosc: number): Srednia => ({ rodzaj: 'liga', wartosc, n: 100 });

describe('średnia, do której odnoszą się słupki', () => {
  it('liga: jedna wspólna średnia (gospodarze i goście razem), ta sama dla obu drużyn', () => {
    expect(sredniaLigi(st(300))?.wartosc).toBeCloseTo(4.89, 9);
    expect(sredniaStatystyki(st(300), 'g', 'liga')).toEqual(sredniaStatystyki(st(300), 'a', 'liga'));
  });
  it('średnia drużyny jest pierwsza na liście, czyli domyślna', () => expect(ODNIESIENIA[0]).toBe('druzyna'));
  it('drużyna, miejsce i rywal z właściwej strony', () => {
    expect(sredniaStatystyki(st(300), 'g', 'druzyna')).toEqual({ rodzaj: 'druzyna', wartosc: 5.5, n: 10 });
    expect(sredniaStatystyki(st(300), 'g', 'miejsce')).toEqual({ rodzaj: 'miejsce', wartosc: 6.2, n: 5 });
    expect(sredniaStatystyki(st(300), 'a', 'miejsce')).toEqual({ rodzaj: 'miejsce', wartosc: 3.4, n: 4 });
    expect(sredniaStatystyki(st(300), 'g', 'rywal')).toEqual({ rodzaj: 'rywal', wartosc: 4.8, n: 9 });
  });
  it('za mała próba ligi: średnia drużyny i prawdziwa nazwa użytej średniej', () => {
    expect(sredniaLigi(st(19))).toBeNull();
    expect(sredniaWykresu(st(19), 'g', 'liga')).toEqual({ rodzaj: 'druzyna', wartosc: 5.5, n: 10 });
    expect(sredniaWykresu(st(20), 'g', 'liga')?.rodzaj).toBe('liga');
  });
  it('lista wyboru bez średnich, których nie ma w danych', () => {
    expect(dostepneOdniesienia({ rozne: st(300) })).toEqual(['druzyna', 'liga', 'miejsce', 'rywal']);
    expect(dostepneOdniesienia({ rozne: st(5) })).toEqual(['druzyna', 'miejsce', 'rywal']);
    expect(dostepneOdniesienia({ rozne: { g: { za: 1, przeciw: null, n: 3 }, a: null, liga: null } })).toEqual(['druzyna']);
    expect(dostepneOdniesienia({})).toEqual([]);
  });
});

describe('słupki i licznik', () => {
  it('od najstarszego, najwyżej 10 meczów, wartość tej drużyny', () => {
    const x = slupkiDruzyny(Array.from({ length: 12 }, (_, i) => w(`d${i}`, [i, 99])), 'rozne');
    expect(x).toHaveLength(10);
    expect(x[0]).toMatchObject({ data: 'd9', wartosc: 9 });
    expect(x[9]).toMatchObject({ data: 'd0', wartosc: 0 });
  });
  it('brak danych to nie zero i nie wchodzi do licznika', () => {
    const x = slupkiDruzyny([w('a', [0, 1]), w('b', undefined), w('c', [6, 1])], 'rozne');
    expect(x.map((y) => y.wartosc)).toEqual([6, null, 0]);
    expect(pokrycieSredniej(x, s5(5))).toEqual({ trafione: 1, mecze: 2 });
  });
  it('równo ze średnią = pokryta; porównanie bez zaokrąglania', () => {
    expect(pokrywa(5, s5(5))).toBe(true);
    expect(pokrywa(5, s5(5.04))).toBe(false); // na ekranie „5,0”
    expect(pokrywa(0, s5(0))).toBe(true);
    expect(pokrywa(null, s5(5))).toBeNull();
    expect(pokrywa(5, null)).toBeNull();
    expect(pokrycieSredniej([], s5(5))).toBeNull();
  });
});
