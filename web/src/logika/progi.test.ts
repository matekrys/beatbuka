import { describe, expect, it } from 'vitest';
import { poziomPewnosci, poziomPokryc } from './progi';

describe('progi kolorów', () => {
  it('pokrycia: 8/10 i 4/5 zielone, 6/10 i 3/5 przygaszone zielone, 5/10 szare', () => {
    expect([poziomPokryc(8, 10), poziomPokryc(4, 5), poziomPokryc(6, 10), poziomPokryc(3, 5), poziomPokryc(5, 10), poziomPokryc(0, 0)])
      .toEqual(['dobry', 'dobry', 'sredni', 'sredni', 'slaby', null]);
  });
  it('pewność: 80% zielona, 70–79% przygaszona zielona, poniżej 70% szara', () => {
    expect([poziomPewnosci(0.8), poziomPewnosci(0.79), poziomPewnosci(0.7), poziomPewnosci(0.65)]).toEqual(['dobry', 'sredni', 'sredni', 'slaby']);
  });
});
