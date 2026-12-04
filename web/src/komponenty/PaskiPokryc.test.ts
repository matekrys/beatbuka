import { describe, expect, it } from 'vitest';
import { kolumnyPokryc } from './PaskiPokryc';

describe('paski pokryć', () => {
  it('6 kolumn: okna x/y z poziomem progu, H2H < 3 meczów przygaszone, bez kolumny Średnia', () => {
    const k = kolumnyPokryc([9, 10, 13, 20, 7, 10, 14, 20, 1, 2, 0, 0]);
    expect(k.map((x) => x.nazwa)).toEqual(['Forma 5', 'Forma 10', 'D/W 5', 'D/W 10', 'H2H', 'Górna ½']);
    expect(k[0]).toMatchObject({ traf: 9, n: 10, poziom: 'dobry' });
    expect(k[1]).toMatchObject({ traf: 13, n: 20, poziom: 'sredni' }); // 65%
    expect(k[3]!.poziom).toBe('sredni'); // 70%
    expect(k[4]).toMatchObject({ traf: 1, n: 2, poziom: 'slaby', przygaszona: true });
    expect(k[5]).toMatchObject({ traf: null, n: null, udzial: null, poziom: null });
  });
  it('bez danych: puste kolumny', () => {
    const k = kolumnyPokryc(null);
    expect(k).toHaveLength(6);
    expect(k.every((x) => x.udzial == null)).toBe(true);
  });
});
