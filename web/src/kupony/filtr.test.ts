import { describe, expect, it } from 'vitest';
import { FILTRY_KUPONOW, PROGI_KUPONOW, celKursu, czytajLiczbe, ileZmienionych, naprawProg, filtrAlgorytmu, jedenNa, minKursPoprawny, naprawFiltryKuponow, zWersji3 } from './filtr';

const TERAZ = new Date('2026-12-05T10:00:00Z');

describe('filtr kuponów', () => {
  it('domyślnie pewność automatyczna (2026-12-11), kontrola rynkiem zawsze (decyzje autora 2026-12-02)', () => {
    expect(FILTRY_KUPONOW.minPewnosc).toBe('auto');
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)).toMatchObject({ pewnoscAuto: true, minPewnosc: 0.7 });
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0.85 }, TERAZ)).toMatchObject({ pewnoscAuto: false, minPewnosc: 0.85 });
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!.bezBrakuRynku).toBe(true);
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0 }, TERAZ)!.bezBrakuRynku).toBe(true);
  });

  it('cele kursu ~2,5 / ~3,5 / ~5 i własny (jedna liczba) zamiast przedziałów (2026-12-11)', () => {
    expect(celKursu(FILTRY_KUPONOW)).toEqual({ cel: 2.5, nazwa: '~2,5' });
    expect(celKursu({ ...FILTRY_KUPONOW, cel: '5' })).toEqual({ cel: 5, nazwa: '~5' });
    expect(celKursu({ ...FILTRY_KUPONOW, cel: 'wlasny', wlasnyCel: 2.8 })).toEqual({ cel: 2.8, nazwa: '~2,8' });
    expect(celKursu({ ...FILTRY_KUPONOW, cel: 'wlasny', wlasnyCel: 1.0 })).toBeNull();
    expect(celKursu({ ...FILTRY_KUPONOW, cel: 'wlasny', wlasnyCel: NaN })).toBeNull();
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, cel: '3.5' }, TERAZ)).toMatchObject({ cel: 3.5, od: 3.5, do: null });
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, cel: 'wlasny', wlasnyCel: NaN }, TERAZ)).toBeNull();
  });

  it('„Więcej ustawień (N zmienionych)”: cel i termin się nie liczą, reszta tak', () => {
    expect(ileZmienionych(FILTRY_KUPONOW)).toBe(0);
    expect(ileZmienionych({ ...FILTRY_KUPONOW, cel: '5', okno: 'dzis', wlasnyCel: 7 })).toBe(0);
    expect(ileZmienionych({ ...FILTRY_KUPONOW, minPewnosc: 0.8, rodzaj: 'bez', ligi: ['anglia-1'] })).toBe(3);
  });

  it('filtry sprzed 2026-12-11 (kupony.v3): dawne domyślne dostają nowe, ręcznie ustawione zostają', () => {
    expect(zWersji3({ przedzial: '2.5-3.5', minPewnosc: 0.7, minKurs: 1.2, okno: '72h' })).toEqual(FILTRY_KUPONOW);
    expect(zWersji3({ przedzial: '5-10', minPewnosc: 0.7, minKurs: 1.1 })).toMatchObject({ cel: '5', minPewnosc: 'auto', minKurs: 1.15 });
    expect(zWersji3({ przedzial: '100+', minPewnosc: 0.85, minKurs: 1.3, rodzaj: 'tylko', okno: 'dzis' })).toMatchObject({ cel: '5', minPewnosc: 0.85, minKurs: 1.3, rodzaj: 'tylko', okno: 'dzis' });
    expect(zWersji3({ przedzial: 'wlasny', wlasnyOd: 4, wlasnyDo: 6 })).toMatchObject({ cel: 'wlasny', wlasnyCel: 4 });
    expect(zWersji3(null)).toEqual(FILTRY_KUPONOW);
  });

  it('filtr algorytmu: grupy strony na grupy kontraktu, kontrola rynkiem, okno', () => {
    const f = filtrAlgorytmu({ ...FILTRY_KUPONOW, grupy: ['strzaly', 'inne'], okno: '24h', minPewnosc: 0.8 }, TERAZ)!;
    expect(f.grupy).toEqual(['strzaly', 'celne', 'faule', 'spalone', 'obrony']);
    expect(f.bezBrakuRynku).toBe(true);
    expect(f.minPewnosc).toBe(0.8);
    expect(f.okno).toEqual({ od: '2026-12-05T10:00:00.000Z', do: '2026-12-06T10:00:00.000Z' });
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!.grupy).toBeNull();
  });

  it('Model pokryć, SuperBets i minimalny kurs zdarzenia (decyzje autora 2026-12-03)', () => {
    const s = filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!;
    expect(s).toMatchObject({ model: 'stat', betbuilder: true, superbets: 'dowolny', sbBezRynku: true, minKurs: 1.15, bezBrakuRynku: true });
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, rodzaj: 'tylko' }, TERAZ)).toMatchObject({ betbuilder: true, superbets: 'tylko' });
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, rodzaj: 'bez' }, TERAZ)).toMatchObject({ betbuilder: false, superbets: 'bez' });
    const p = filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0 }, TERAZ, 'pokrycia')!;
    expect(p).toMatchObject({ model: 'pokrycia', bezBrakuRynku: false, minPewnosc: 0.7, maksBB: 0 }); // „dowolna” → 70% w obu modelach
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minKurs: 1.25 }, TERAZ)!.minKurs).toBe(1.25);
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minKurs: NaN }, TERAZ)).toBeNull();
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minKurs: 5.5 }, TERAZ)).toBeNull();
    expect([1.01, 1.1, 5].every(minKursPoprawny)).toBe(true);
    expect([1, 5.01, NaN].some(minKursPoprawny)).toBe(false);
  });

  it('liczby po polsku i „1 na N”', () => {
    expect(czytajLiczbe('2,45')).toBe(2.45);
    expect(czytajLiczbe(' 3.1 ')).toBe(3.1);
    expect(czytajLiczbe('abc')).toBeNaN();
    expect(jedenNa(0.014)).toBe('71');
    expect(jedenNa(0.0042)).toBe('240');
    expect(jedenNa(0.45)).toBeNull();
  });

  // Błąd z /test/ 2026-12-03: zapisany w przeglądarce filtr, którego algorytm nie przyjmuje (min. kurs „null” po zapisaniu NaN,
  // pole ze starszej wersji), zostawiał ekran Kupony w stanie wczytywania. Pamięć przeglądarki → zawsze poprawny filtr.
  it('filtry z pamięci przeglądarki: błędne pola wracają do domyślnych, filtr algorytmu zawsze powstaje', () => {
    const zepsute: unknown[] = [
      null, 'x', 42, [], {},
      { minKurs: null }, { minKurs: '1,10' }, { minKurs: 0.5 }, { minKurs: 9 },
      { cel: '1.5' }, { cel: null }, { wlasnyCel: 'x' }, { okno: 'tydzien' }, { ligi: 'anglia-1' }, { grupy: ['zle', 'gole'] },
      { maksZdarzen: 'dużo' }, { minPewnosc: null }, { tylkoValue: 'tak' }, { rodzaj: 'super' },
    ];
    for (const x of zepsute) {
      const f = naprawFiltryKuponow(x);
      expect(Object.keys(f).sort()).toEqual(Object.keys(FILTRY_KUPONOW).sort());
      expect(filtrAlgorytmu(f, TERAZ), JSON.stringify(x)).not.toBeNull();
    }
    expect(naprawFiltryKuponow({ minKurs: null }).minKurs).toBe(1.15);
    expect(naprawFiltryKuponow({ minKurs: 1.1 }).minKurs).toBe(1.1); // zapisane w przeglądarce 1,10 zostaje
    expect(naprawFiltryKuponow({ grupy: ['zle', 'gole'] }).grupy).toEqual(['gole']);
    expect(naprawFiltryKuponow({ betbuilder: false }).rodzaj).toBe('bez');
    expect(naprawFiltryKuponow({ betbuilder: true }).rodzaj).toBe('dowolny');
    expect(naprawFiltryKuponow({ rodzaj: 'tylko', minKurs: 1.3, cel: '5' })).toMatchObject({ rodzaj: 'tylko', minKurs: 1.3, cel: '5' });
    // własny cel zapisany jako błędny zostaje (komunikat przy polu), ale ekran pokazuje „Popraw filtry”, nie wczytywanie
    expect(filtrAlgorytmu(naprawFiltryKuponow({ cel: 'wlasny', wlasnyCel: 0.5 }), TERAZ)).toBeNull();
  });

  it('progi pewności 70–90% w obu modelach, stare „dowolna” i < 70% → 70%; BetBuilder domyślnie dowolnie (2026-12-11)', () => {
    expect(PROGI_KUPONOW).toEqual([0.7, 0.75, 0.8, 0.85, 0.9]);
    expect(naprawFiltryKuponow({}).minPewnosc).toBe('auto');
    expect(naprawFiltryKuponow({ minPewnosc: 'auto' }).minPewnosc).toBe('auto');
    expect(naprawFiltryKuponow({ minPewnosc: 0 }).minPewnosc).toBe(0.7);
    expect(naprawFiltryKuponow({ minPewnosc: 0.5 }).minPewnosc).toBe(0.7);
    expect(naprawFiltryKuponow({ minPewnosc: 0.6 }).minPewnosc).toBe(0.7);
    expect(naprawFiltryKuponow({ minPewnosc: 0.8 }).minPewnosc).toBe(0.8);
    expect(naprawFiltryKuponow({ minPewnosc: 0.82 }).minPewnosc).toBe(0.8);
    expect(naprawProg(0.95)).toBe(0.9);
    expect(FILTRY_KUPONOW.maksBB).toBe(0);
    expect(naprawFiltryKuponow({}).maksBB).toBe(0);
    expect(naprawFiltryKuponow({ maksBB: 4 }).maksBB).toBe(4);
    expect(naprawFiltryKuponow({ maksBB: 7 }).maksBB).toBe(0);
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)).toMatchObject({ maksBB: 0 });
    for (const model of ['stat', 'pokrycia'] as const) {
      expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0, maksBB: 3 }, TERAZ, model)).toMatchObject({ minPewnosc: 0.7, maksBB: 3 });
    }
  });
});

describe('migracja „Zdarzeń w BetBuilderze” (2026-12-11: domyślnie „Dowolnie”)', () => {
  it('stary zapis z dawnym domyślnym „do 2” przechodzi na „Dowolnie”, „do 3” i „do 4” zostają', () => {
    expect(naprawFiltryKuponow({ maksBB: 2 }).maksBB).toBe(0);
    expect(naprawFiltryKuponow({ maksBB: 3 }).maksBB).toBe(3);
    expect(naprawFiltryKuponow({ maksBB: 4, rodzaj: 'tylko' })).toMatchObject({ maksBB: 4, rodzaj: 'tylko' });
  });
  it('zapis nowej strony: ręcznie wybrane „do 2” zostaje, „Dowolnie” zostaje', () => {
    expect(naprawFiltryKuponow({ maksBB: 2, wersja: 2 }).maksBB).toBe(2);
    expect(naprawFiltryKuponow({ maksBB: 0, wersja: 2 }).maksBB).toBe(0);
    expect(naprawFiltryKuponow({ maksBB: 2 }).wersja).toBe(2);
  });
  it('filtry z wersji 3 (sprzed 11.12) też dostają „Dowolnie”', () => {
    expect(zWersji3({ przedzial: '2.5-3.5', maksBB: 2 }).maksBB).toBe(0);
  });
  it('domyślne nie liczą się do „Więcej ustawień (N zmienionych)”, „do 2” tak', () => {
    expect(ileZmienionych(naprawFiltryKuponow({ maksBB: 2 }))).toBe(0);
    expect(ileZmienionych({ ...FILTRY_KUPONOW, maksBB: 2 })).toBe(1);
  });
});
