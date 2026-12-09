import { describe, expect, it } from 'vitest';
import { FILTRY_KUPONOW, PROGI_KUPONOW, czytajLiczbe, naprawProg, filtrAlgorytmu, jedenNa, minKursPoprawny, naprawFiltryKuponow, przedzialKursu } from './filtr';

const TERAZ = new Date('2026-12-05T10:00:00Z');

describe('filtr kuponów', () => {
  it('domyślnie pewność od 70%, kontrola rynkiem zawsze (decyzje autora 2026-12-02)', () => {
    expect(FILTRY_KUPONOW.minPewnosc).toBe(0.7);
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!.minPewnosc).toBe(0.7);
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!.bezBrakuRynku).toBe(true);
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0 }, TERAZ)!.bezBrakuRynku).toBe(true);
  });

  it('przedziały stałe i własny', () => {
    expect(przedzialKursu({ ...FILTRY_KUPONOW, przedzial: '100+' })).toEqual({ od: 100, do: null, nazwa: '100+' });
    expect(przedzialKursu({ ...FILTRY_KUPONOW, przedzial: 'wlasny', wlasnyOd: 1.8, wlasnyDo: 2.2 })).toEqual({ od: 1.8, do: 2.2, nazwa: '1,8–2,2' });
    expect(przedzialKursu({ ...FILTRY_KUPONOW, przedzial: 'wlasny', wlasnyOd: 20, wlasnyDo: null })?.nazwa).toBe('20+');
    expect(przedzialKursu({ ...FILTRY_KUPONOW, przedzial: 'wlasny', wlasnyOd: 3, wlasnyDo: 2 })).toBeNull();
    expect(przedzialKursu({ ...FILTRY_KUPONOW, przedzial: 'wlasny', wlasnyOd: 1.0, wlasnyDo: 2 })).toBeNull();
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
    expect(s).toMatchObject({ model: 'stat', betbuilder: true, superbets: 'dowolny', sbBezRynku: true, minKurs: 1.2, bezBrakuRynku: true });
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, rodzaj: 'tylko' }, TERAZ)).toMatchObject({ betbuilder: true, superbets: 'tylko' });
    expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, rodzaj: 'bez' }, TERAZ)).toMatchObject({ betbuilder: false, superbets: 'bez' });
    const p = filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0 }, TERAZ, 'pokrycia')!;
    expect(p).toMatchObject({ model: 'pokrycia', bezBrakuRynku: false, minPewnosc: 0.7, maksBB: 2 }); // „dowolna” → 70% w obu modelach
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
      { przedzial: '1.5-2.5' }, { przedzial: null }, { okno: 'tydzien' }, { ligi: 'anglia-1' }, { grupy: ['zle', 'gole'] },
      { maksZdarzen: 'dużo' }, { minPewnosc: null }, { tylkoValue: 'tak' }, { rodzaj: 'super' },
    ];
    for (const x of zepsute) {
      const f = naprawFiltryKuponow(x);
      expect(Object.keys(f).sort()).toEqual(Object.keys(FILTRY_KUPONOW).sort());
      expect(filtrAlgorytmu(f, TERAZ), JSON.stringify(x)).not.toBeNull();
    }
    expect(naprawFiltryKuponow({ minKurs: null }).minKurs).toBe(1.2);
    expect(naprawFiltryKuponow({ minKurs: 1.1 }).minKurs).toBe(1.1); // zapisane w przeglądarce 1,10 zostaje
    expect(naprawFiltryKuponow({ grupy: ['zle', 'gole'] }).grupy).toEqual(['gole']);
    expect(naprawFiltryKuponow({ betbuilder: false }).rodzaj).toBe('bez');
    expect(naprawFiltryKuponow({ betbuilder: true }).rodzaj).toBe('dowolny');
    expect(naprawFiltryKuponow({ rodzaj: 'tylko', minKurs: 1.3, przedzial: '100+' })).toMatchObject({ rodzaj: 'tylko', minKurs: 1.3, przedzial: '100+' });
    // własny przedział zapisany jako błędny zostaje (komunikat przy polu), ale ekran pokazuje „Popraw filtry”, nie wczytywanie
    expect(filtrAlgorytmu(naprawFiltryKuponow({ przedzial: 'wlasny', wlasnyOd: 0.5 }), TERAZ)).toBeNull();
  });

  it('progi pewności 70–90% w obu modelach, stare „dowolna” i < 70% → 70%; BetBuilder domyślnie do 2 zdarzeń (2026-12-09)', () => {
    expect(PROGI_KUPONOW).toEqual([0.7, 0.75, 0.8, 0.85, 0.9]);
    expect(naprawFiltryKuponow({ minPewnosc: 0 }).minPewnosc).toBe(0.7);
    expect(naprawFiltryKuponow({ minPewnosc: 0.5 }).minPewnosc).toBe(0.7);
    expect(naprawFiltryKuponow({ minPewnosc: 0.6 }).minPewnosc).toBe(0.7);
    expect(naprawFiltryKuponow({ minPewnosc: 0.8 }).minPewnosc).toBe(0.8);
    expect(naprawFiltryKuponow({ minPewnosc: 0.82 }).minPewnosc).toBe(0.8);
    expect(naprawProg(0.95)).toBe(0.9);
    expect(FILTRY_KUPONOW.maksBB).toBe(2);
    expect(naprawFiltryKuponow({}).maksBB).toBe(2);
    expect(naprawFiltryKuponow({ maksBB: 4 }).maksBB).toBe(4);
    expect(naprawFiltryKuponow({ maksBB: 7 }).maksBB).toBe(2);
    for (const model of ['stat', 'pokrycia'] as const) {
      expect(filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0, maksBB: 3 }, TERAZ, model)).toMatchObject({ minPewnosc: 0.7, maksBB: 3 });
    }
  });
});
