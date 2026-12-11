import { describe, expect, it } from 'vitest';
import { KLASA_DS, poziomPewnosci, poziomPokryc } from './progi';

describe('progi kolorów (≥ 80% hit, 60–79% mid, < 60% miss)', () => {
  it('pokrycia: 8/10 i 4/5 dobre, 6/10 i 3/5 średnie, 5/10 słabe, brak próby bez poziomu', () => {
    expect([poziomPokryc(8, 10), poziomPokryc(4, 5), poziomPokryc(6, 10), poziomPokryc(3, 5), poziomPokryc(5, 10), poziomPokryc(0, 0)])
      .toEqual(['dobry', 'dobry', 'sredni', 'sredni', 'slaby', null]);
  });
  it('pewność: te same progi co pokrycia', () => {
    expect([poziomPewnosci(0.8), poziomPewnosci(0.79), poziomPewnosci(0.6), poziomPewnosci(0.59)]).toEqual(['dobry', 'sredni', 'sredni', 'slaby']);
  });
  it('klasy design systemu', () => {
    expect([KLASA_DS[poziomPewnosci(0.9)], KLASA_DS[poziomPewnosci(0.7)], KLASA_DS[poziomPewnosci(0.3)]]).toEqual(['t-hi', 't-mid', 't-lo']);
  });
});
