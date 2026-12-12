import { describe, expect, it } from 'vitest';
import { nazwaZrodla, zOferty } from './zrodlo';

describe('nazwy źródeł', () => {
  it('źródło z ofertą z bramki i z plików strony to „Oferta”', () => {
    for (const z of ['superbet', 'Superbet', 'oferta', 'Oferta']) {
      expect(zOferty(z)).toBe(true);
      expect(nazwaZrodla(z)).toBe('Oferta');
    }
  });
  it('pozostałe źródła bez zmian', () => {
    for (const z of ['API-Football', 'OddsPapi', 'football-data.co.uk']) {
      expect(zOferty(z)).toBe(false);
      expect(nazwaZrodla(z)).toBe(z);
    }
  });
});
