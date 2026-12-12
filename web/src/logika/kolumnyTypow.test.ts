import { describe, expect, it } from 'vitest';
import { FILTRY_DOMYSLNE, ileZmienionych, wyczyszczoneFiltry } from './filtry';
import { KOLUMNY, OPCJE_SORTOWANIA, poSortowaniu } from './kolumnyTypow';

describe('sortowanie Pokryć', () => {
  it('pole „Sortuj” ma dokładnie te kolumny, które sortuje tabela, z czytelną i inną dla każdej nazwą', () => {
    const zTabeli = KOLUMNY.flatMap((k) => (k.id ? [k.id] : []));
    expect(OPCJE_SORTOWANIA.map((o) => o.id).sort()).toEqual([...zTabeli].sort());
    expect(OPCJE_SORTOWANIA[0]!.id).toBe(FILTRY_DOMYSLNE.sort);
    expect(new Set(OPCJE_SORTOWANIA.map((o) => o.nazwa)).size).toBe(zTabeli.length);
    expect(OPCJE_SORTOWANIA.find((o) => o.id === 'f10')!.nazwa).toBe('Pokrycia z 10 meczów');
  });
  it('inna kolumna zaczyna od swojego kierunku, ta sama go odwraca; licznik filtrów bez zmian', () => {
    const start = poSortowaniu(FILTRY_DOMYSLNE, 'start');
    expect(start).toMatchObject({ sort: 'start', kierunek: 'rosnaco' });
    expect(poSortowaniu(start, 'start').kierunek).toBe('malejaco');
    expect(poSortowaniu(start, 'kurs')).toMatchObject({ sort: 'kurs', kierunek: 'malejaco' });
    expect(ileZmienionych(start)).toBe(0);
  });
  it('„Wyczyść filtry” nie rusza sortowania', () => {
    expect(wyczyszczoneFiltry({ ...poSortowaniu(FILTRY_DOMYSLNE, 'kurs'), minPewnosc: 0.8, grupy: ['gole'] })).toEqual({ ...FILTRY_DOMYSLNE, sort: 'kurs', kierunek: 'malejaco' });
  });
});
