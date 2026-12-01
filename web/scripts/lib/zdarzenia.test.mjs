import { describe, expect, it } from 'vitest';
import { trafia, bezMarzy, kluczGrupy } from './zdarzenia.mjs';

const r = (stat, zakres, podmiot, typ) => ({ stat, zakres, podmiot, typ });
const mecz = (g, a, extra = {}) => ({ gole: [g, a], ...extra });

describe('trafia: czy zdarzenie weszłoby w danym meczu (g = nasz gospodarz)', () => {
  it('1X2, podwójna, DNB', () => {
    expect(trafia(r('gole', 'mecz', 'suma', '1x2'), '1', null, mecz(2, 1))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', '1x2'), 'X', null, mecz(2, 1))).toBe(false);
    expect(trafia(r('gole', 'mecz', 'suma', 'podwojna'), 'X2', null, mecz(1, 1))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'dnb'), '2', null, mecz(1, 1))).toBe(null); // zwrot się nie liczy
  });
  it('powyżej/poniżej dla sumy i podmiotu', () => {
    const m = mecz(1, 0, { rozne: [6, 4] });
    expect(trafia(r('rozne', 'mecz', 'suma', 'ou'), 'pow', 8.5, m)).toBe(true);
    expect(trafia(r('rozne', 'mecz', 'g', 'ou'), 'pon', 5.5, m)).toBe(false);
    expect(trafia(r('rozne', 'mecz', 'a', 'ou'), 'pon', 5.5, m)).toBe(true);
    expect(trafia(r('kartki', 'mecz', 'suma', 'ou'), 'pow', 3.5, m)).toBe(null); // brak danych
  });
  it('2. połowa = mecz − 1. połowa', () => {
    const m = { gole: [3, 1], gole_1p: [1, 0] };
    expect(trafia(r('gole', '2p', 'suma', 'ou'), 'pow', 2.5, m)).toBe(true);
    expect(trafia(r('gole', '1p', 'suma', '1x2'), '1', null, m)).toBe(true);
  });
  it('BTTS, każda powyżej, parzystość, przedział, dokładny', () => {
    expect(trafia(r('gole', 'mecz', 'suma', 'btts'), 'tak', null, mecz(2, 1))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'btts'), 'nie', null, mecz(2, 0))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'kazda_pow'), 'tak', 1.5, mecz(2, 1))).toBe(false);
    expect(trafia(r('gole', 'mecz', 'suma', 'parzyste'), 'parz', null, mecz(2, 2))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'multi'), '2-3', null, mecz(2, 1))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'multi'), '3+', null, mecz(1, 1))).toBe(false);
    expect(trafia(r('gole', 'mecz', 'suma', 'dokladny'), '2:1', null, mecz(2, 1))).toBe(true);
  });
  it('handicapy: azjatycki (linia drużyny, na którą stawiamy), europejski (linia gospodarza)', () => {
    expect(trafia(r('gole', 'mecz', 'suma', 'handicap_azj'), '1', -1.5, mecz(2, 0))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'handicap_azj'), '2', 1.5, mecz(2, 0))).toBe(false);
    expect(trafia(r('gole', 'mecz', 'suma', 'handicap_azj'), '1', -1, mecz(1, 0))).toBe(null); // zwrot
    expect(trafia(r('gole', 'mecz', 'suma', 'handicap_eur'), 'X', -1, mecz(1, 0))).toBe(true);
    expect(trafia(r('gole', 'mecz', 'suma', 'handicap_eur'), '2', 1, mecz(0, 2))).toBe(true);
  });
});

describe('pewność rynkowa: kurs bez marży', () => {
  it('dzieli 1/kurs przez sumę grupy', () => {
    const p = bezMarzy([2.0, 2.0]);
    expect(p[0]).toBeCloseTo(0.5);
    const q = bezMarzy([1.9, 1.9]);
    expect(q[0]).toBeCloseTo(0.5);
    const t = bezMarzy([3.25, 3.7, 2]);
    expect(t.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(t[2]).toBeGreaterThan(t[0]);
  });
  it('klucz grupy: azjatycki paruje linie przeciwnych stron', () => {
    const az = r('gole', 'mecz', 'suma', 'handicap_azj');
    expect(kluczGrupy(1, az, '1', -1.5)).toBe(kluczGrupy(1, az, '2', 1.5));
    const ou = r('gole', 'mecz', 'suma', 'ou');
    expect(kluczGrupy(2, ou, 'pow', 2.5)).toBe(kluczGrupy(2, ou, 'pon', 2.5));
    expect(kluczGrupy(2, ou, 'pow', 2.5)).not.toBe(kluczGrupy(2, ou, 'pow', 3.5));
  });
});
