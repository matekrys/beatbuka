import { describe, expect, it } from 'vitest';
import { kolumnyPokryc, rozbicieOkna, type KontekstPokryc } from './PaskiPokryc';
import { oknaGospodarza } from '../../../kupony/kupony.ts';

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
  it('rozbicie na drużyny: zdarzenie drużynowe strzelone / stracone, meczowe bez podpisu, H2H liczba meczów', () => {
    // pokrycia int[14]: gospodarz f5 5/5, f10 9/10, u siebie 4/5; gość …; pokrycia_gosp: dw10 8/10, górna 3/4
    const pk = [5, 5, 9, 10, 4, 5, 0, 5, 0, 10, 0, 5, 3, 4];
    const gosp = oknaGospodarza(pk, [8, 10, 3, 4]);
    expect(gosp).toEqual([5, 5, 9, 10, 4, 5, 8, 10, 3, 4]);
    const k: KontekstPokryc = { gospodarz: 'Bournemouth', gosc: 'Hull City', gosp, stat: 'gole', podmiot: 'g' };
    // okno f5 = 10/10: gospodarz 5/5, gość 5/5 (u gościa liczymy gole, które stracił)
    expect(rozbicieOkna('f5', 10, 10, k)).toBe('Bournemouth 5/5 (strzelone) · Hull City 5/5 (stracone)');
    expect(rozbicieOkna('f5', 10, 10, { ...k, podmiot: 'a' })).toBe('Bournemouth 5/5 (stracone) · Hull City 5/5 (strzelone)');
    expect(rozbicieOkna('dw5', 7, 10, { ...k, stat: 'rozne' })).toBe('Bournemouth u siebie 4/5 (własne) · Hull City na wyjeździe 3/5 (rywali)');
    expect(rozbicieOkna('f10', 13, 20, { ...k, podmiot: 'suma' })).toBe('Bournemouth 9/10 · Hull City 4/10');
    expect(rozbicieOkna('gorna', 5, 9, { ...k, podmiot: 'suma' })).toBe('Bournemouth 3/4 · Hull City 2/5');
    expect(rozbicieOkna('h2h', 3, 4, k)).toBe('4 mecze bezpośrednie obu drużyn');
    // starsze dane bez pokrycia_gosp: dw10 i górna bez rozbicia, f5 działa
    const bez = { ...k, gosp: oknaGospodarza(pk, null) };
    expect(rozbicieOkna('dw10', 15, 20, bez)).toBeNull();
    expect(rozbicieOkna('f5', 10, 10, bez)).not.toBeNull();
    expect(rozbicieOkna('f5', 10, 10, { ...k, gosp: null })).toBeNull();
    expect(kolumnyPokryc([10, 10, 13, 20, 7, 10, 15, 20, 3, 4, 5, 9], k)[0]!.rozbicie).toContain('Bournemouth 5/5');
  });
});
