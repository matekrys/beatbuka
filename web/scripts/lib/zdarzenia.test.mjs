import { describe, expect, it } from 'vitest';
import { bezMarzy, kluczGrupy } from './zdarzenia.mjs';

const r = (typ) => ({ stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ });

describe('pewność z kursu bez marży', () => {
  it('dzieli 1/kurs przez sumę grupy', () => {
    expect(bezMarzy([2.0, 2.0])[0]).toBeCloseTo(0.5);
    const t = bezMarzy([3.25, 3.7, 2]);
    expect(t.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(t[2]).toBeGreaterThan(t[0]);
  });
  it('klucz grupy: azjatycki paruje linie przeciwnych stron', () => {
    expect(kluczGrupy(1, r('handicap_azj'), '1', -1.5)).toBe(kluczGrupy(1, r('handicap_azj'), '2', 1.5));
    expect(kluczGrupy(2, r('ou'), 'pow', 2.5)).toBe(kluczGrupy(2, r('ou'), 'pon', 2.5));
    expect(kluczGrupy(2, r('ou'), 'pow', 2.5)).not.toBe(kluczGrupy(2, r('ou'), 'pow', 3.5));
  });
});
