import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GrupaBB } from '../../../kupony/sprawdzanie.ts';
import type { KursZestawu, ZestawBB } from '../bramka';
import { CZAS_ZAPYTANIA, PRZERWA, WAZNOSC, kursyGrup, sprawdzGrupy, ustawZrodloDoTestow, znaneKursy } from './laczneKursy';

const g = (n: number): GrupaBB => ({ klucz: `m${n}#a&b`, mecz: `m${n}`, zdarzenia: ['a', 'b'] });
const zrodlo = (f: (z: ZestawBB[]) => Promise<KursZestawu[]>) => {
  const laczneKursy = vi.fn(f);
  ustawZrodloDoTestow({ laczneKursy });
  return laczneKursy;
};
const dobre = async (z: ZestawBB[]): Promise<KursZestawu[]> => z.map(() => ({ stan: 'dostepny', kurs: 2.5 }));

describe('sprawdzanie łącznych kursów przez bramkę', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('pyta o brakujące, pamięta, po terminie pyta znowu', async () => {
    const f = zrodlo(dobre);
    expect(await sprawdzGrupy([g(1)])).toEqual(new Map([[g(1).klucz, { kurs: 2.5 }]]));
    await sprawdzGrupy([g(1), g(2)]);
    expect(f.mock.calls.map(([z]) => z.map((x) => x.mecz))).toEqual([['m1'], ['m2']]);
    vi.advanceTimersByTime(WAZNOSC + 1);
    expect(znaneKursy().size).toBe(0);
    await sprawdzGrupy([g(1)]);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('najwyżej 15 zestawów w zapytaniu; to samo równolegle pyta raz', async () => {
    const f = zrodlo(dobre);
    const grupy = Array.from({ length: 20 }, (_, i) => g(i));
    const [a, b] = await Promise.all([sprawdzGrupy(grupy.slice(0, 15)), sprawdzGrupy(grupy)]);
    expect([a.size, b.size]).toEqual([15, 20]);
    expect(f.mock.calls.map(([z]) => z.length)).toEqual([15, 5]);
  });
  it('niedostępny = zablokowany, nieznany = brak wpisu', async () => {
    zrodlo(async () => [{ stan: 'niedostepny' }, { stan: 'nieznany' }]);
    expect(await sprawdzGrupy([g(1), g(2)])).toEqual(new Map([[g(1).klucz, { zablokowana: true }]]));
  });
  it('bramka bez trasy albo awaria: bez błędu, przerwa w pytaniach, stary kurs znika', async () => {
    let dziala = true;
    const f = zrodlo(async (z) => { if (!dziala) throw new Error('404'); return dobre(z); });
    await sprawdzGrupy([g(1)]);
    vi.advanceTimersByTime(WAZNOSC + 1);
    dziala = false;
    expect((await sprawdzGrupy([g(1)])).size).toBe(0);
    expect(kursyGrup.value.size).toBe(0);
    await sprawdzGrupy([g(2)]);
    expect(f).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(PRZERWA + 1);
    dziala = true;
    expect((await sprawdzGrupy([g(2)])).size).toBe(1);
  });
  it('bramka milczy: po limicie czasu kursy orientacyjne', async () => {
    zrodlo(() => new Promise(() => {}));
    const p = sprawdzGrupy([g(1)]);
    await vi.advanceTimersByTimeAsync(CZAS_ZAPYTANIA + 1);
    expect((await p).size).toBe(0);
  });
});
