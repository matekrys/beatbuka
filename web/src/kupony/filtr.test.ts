import { describe, expect, it } from 'vitest';
import { FILTRY_KUPONOW, czytajLiczbe, filtrAlgorytmu, jedenNa, minKursPoprawny, przedzialKursu } from './filtr';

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
    const f = filtrAlgorytmu({ ...FILTRY_KUPONOW, grupy: ['strzaly', 'inne'], okno: '24h', minPewnosc: 0.6 }, TERAZ)!;
    expect(f.grupy).toEqual(['strzaly', 'celne', 'faule', 'spalone', 'obrony']);
    expect(f.bezBrakuRynku).toBe(true);
    expect(f.minPewnosc).toBe(0.6);
    expect(f.okno).toEqual({ od: '2026-12-05T10:00:00.000Z', do: '2026-12-06T10:00:00.000Z' });
    expect(filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!.grupy).toBeNull();
  });

  it('Model pokryć, SuperBets i minimalny kurs zdarzenia (decyzje autora 2026-12-03)', () => {
    const s = filtrAlgorytmu(FILTRY_KUPONOW, TERAZ)!;
    expect(s).toMatchObject({ model: 'stat', betbuilder: true, sbBezRynku: true, minKurs: 1.1, bezBrakuRynku: true });
    const p = filtrAlgorytmu({ ...FILTRY_KUPONOW, minPewnosc: 0 }, TERAZ, 'pokrycia')!;
    expect(p).toMatchObject({ model: 'pokrycia', bezBrakuRynku: false, minPewnosc: 0.6 });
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
});
