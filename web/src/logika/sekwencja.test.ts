import { describe, expect, it } from 'vitest';
import type { Szczegoly } from '../typy';
import { sekwencje } from './sekwencja';

const wiersz = (data: string, dom: boolean, rozne: [number, number], gole: [number, number] = [1, 0]) =>
  ({ data, liga: 'x', dom, rywal: 'R', wynik: 'W', gole, gole_1p: null, rozne } as never);

const sz: Szczegoly = {
  historia: { g: 'Lech', a: 'Legia' },
  forma: {
    // najnowsze pierwsze, pary z perspektywy drużyny: [drużyna, rywal]
    g: [wiersz('2026-11-30', true, [7, 2]), wiersz('2026-11-23', false, [3, 5]), wiersz('2026-11-16', true, [6, 4])],
    a: [wiersz('2026-11-29', false, [2, 6]), wiersz('2026-11-22', true, [8, 1])],
  },
  h2h: [{ data: '2026-03-01', liga: 'x', gospodarz: 'Legia', gosc: 'Lech', gole: [0, 2], gole_1p: null, rozne: [3, 9] } as never],
  statystyki: {},
};
// „gospodarz: powyżej 4,5 rożnego”
const z = { statystyka: 'rozne', zakres: 'mecz' as const, podmiot: 'g' as const, typ: 'ou', wybor: 'pow', linia: 4.5 };

describe('sekwencja trafień (grafika pokryć)', () => {
  it('gospodarz liczy własne rożne, kolejność od najstarszego, kropka = mecz u siebie', () => {
    const s = sekwencje(z, sz, [0, 0, 2, 3, 2, 2, 0, 0, 1, 2, 0, 0, 1, 1])!;
    expect(s.g!.map((k) => k.traf)).toEqual([true, false, true]);
    expect(s.g!.map((k) => k.rola)).toEqual([true, false, true]);
  });
  it('gość: zdarzenie gospodarza liczy rożne rywala gościa (perspektywa jak w pokrycia.py), H2H odwrócone', () => {
    const s = sekwencje(z, sz, [0, 0, 2, 3, 2, 2, 0, 0, 1, 2, 0, 0, 1, 1])!;
    expect(s.a!.map((k) => k.traf)).toEqual([false, true]); // od najstarszego: rywal 1 rożny, potem 6
    expect(s.h2h!.map((k) => k.traf)).toEqual([true]); // Lech (dziś gospodarz) miał 9 rożnych
  });
  it('niezgodność z licznikami Etapu 3 → null (strona pokaże same liczniki)', () => {
    const s = sekwencje(z, sz, [0, 0, 3, 3, 0, 0, 0, 0, 1, 2, 0, 0, 1, 1])!;
    expect(s.g).toBeNull();
  });
});
