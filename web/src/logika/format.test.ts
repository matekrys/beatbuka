import { describe, expect, it } from 'vitest';
import { kurs, kwota, dzienNaglowek, etykietaDnia, kiedyDS, procent, value, liczba, ileTemu, kiedy, godzina, nazwaZdarzenia, grupaRynku, jednostki } from './format';

describe('liczby po polsku', () => {
  it('kurs zawsze z dwoma miejscami i kropką (design system)', () => {
    expect(kurs(2.1)).toBe('2.10');
    expect(kurs(1.005)).toBe('1.01');
    expect(kurs(17)).toBe('17.00');
    expect(kurs(150)).toBe('150.00');
  });
  it('kwota z przecinkiem', () => {
    expect(kwota(2.214)).toBe('2,21');
    expect(kwota(10)).toBe('10,00');
  });
  it('procent pewności bez miejsc po przecinku', () => {
    expect(procent(0.856)).toBe('86%');
    expect(procent(1)).toBe('100%');
    expect(procent(0.004)).toBe('0%');
  });
  it('procent z jednym miejscem na życzenie', () => {
    expect(procent(0.0123, 1)).toBe('1,2%');
  });
  it('value ze znakiem, minus typograficzny', () => {
    expect(value(0.125)).toBe('+12,5%');
    expect(value(-0.01)).toBe('−1,0%');
    expect(value(0)).toBe('0,0%');
  });
  it('liczba z przecinkiem', () => {
    expect(liczba(10.8, 1)).toBe('10,8');
    expect(liczba(1234.5, 1)).toBe('1234,5');
  });
  it('jednostki ze znakiem', () => {
    expect(jednostki(3.42)).toBe('+3,42 j');
    expect(jednostki(-1)).toBe('−1,00 j');
  });
});

describe('czas po polsku', () => {
  const teraz = new Date('2026-12-01T17:00:00Z'); // 18:00 w Polsce
  it('dni na liście meczów', () => {
    expect(etykietaDnia('2026-12-01', teraz)).toBe('Dziś');
    expect(etykietaDnia('2026-12-02', teraz)).toBe('Jutro');
    expect(etykietaDnia('2026-12-03', teraz)).toBe('Czw., 3 gru');
    expect(dzienNaglowek('2026-12-03T12:00:00Z')).toBe('Czwartek, 3 grudnia');
    expect(kiedyDS('2026-12-02T16:30:00Z', teraz)).toBe('Jutro, 17:30');
  });
  it('ile temu', () => {
    expect(ileTemu('2026-12-01T16:59:40Z', teraz)).toBe('przed chwilą');
    expect(ileTemu('2026-12-01T16:48:00Z', teraz)).toBe('12 min temu');
    expect(ileTemu('2026-12-01T14:30:00Z', teraz)).toBe('2 h 30 min temu');
    expect(ileTemu('2026-11-29T17:00:00Z', teraz)).toBe('2 dni temu');
    expect(ileTemu('2026-11-30T17:00:00Z', teraz)).toBe('1 dzień temu');
  });
  it('godzina w strefie Polski', () => {
    expect(godzina('2026-12-01T19:30:00Z')).toBe('20:30');
    expect(godzina('2026-07-01T19:30:00Z')).toBe('21:30');
  });
  it('kiedy: dziś, jutro, dzień tygodnia', () => {
    expect(kiedy('2026-12-01T19:30:00Z', teraz)).toBe('dziś 20:30');
    expect(kiedy('2026-12-01T23:30:00Z', teraz)).toBe('jutro 00:30');
    expect(kiedy('2026-12-03T18:00:00Z', teraz)).toBe('czw 19:00');
    expect(kiedy('2026-12-20T18:00:00Z', teraz)).toBe('20.12 19:00');
  });
});

describe('nazwy zdarzeń', () => {
  const m = { gospodarz: 'Lech', gosc: 'Legia' };
  const r = (stat: string, zakres: string, podmiot: string, typ: string) => ({ stat, zakres, podmiot, typ });
  it('1X2 i podwójna szansa', () => {
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', '1x2'), '1', null, m)).toBe('Lech: wygrana');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', '1x2'), 'X', null, m)).toBe('Remis');
    expect(nazwaZdarzenia(r('gole', '1p', 'suma', '1x2'), '2', null, m)).toBe('1. połowa: Legia: wygrana');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'podwojna'), '1X', null, m)).toBe('Lech lub remis');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'podwojna'), '12', null, m)).toBe('Bez remisu');
  });
  it('powyżej/poniżej z podmiotem i połową', () => {
    expect(nazwaZdarzenia(r('rozne', 'mecz', 'suma', 'ou'), 'pow', 8.5, m)).toBe('Rożne: powyżej 8,5');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'g', 'ou'), 'pon', 1.5, m)).toBe('Lech: poniżej 1,5 gola');
    expect(nazwaZdarzenia(r('kartki', '2p', 'a', 'ou'), 'pow', 1.5, m)).toBe('2. połowa: Legia: kartki powyżej 1,5');
  });
  it('BTTS, handicap, dokładny wynik, parzystość', () => {
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'btts'), 'tak', null, m)).toBe('Obie drużyny strzelą: tak');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'handicap_azj'), '1', -1.5, m)).toBe('Handicap: Lech (−1,5)');
    expect(nazwaZdarzenia(r('rozne', 'mecz', 'suma', 'handicap_azj'), '2', 2.5, m)).toBe('Rożne, handicap: Legia (+2,5)');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'handicap_eur'), 'X', -1, m)).toBe('Handicap 1X2 (−1): remis');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'dokladny'), '2:1', null, m)).toBe('Dokładny wynik: 2:1');
    expect(nazwaZdarzenia(r('rozne', 'mecz', 'suma', 'parzyste'), 'parz', null, m)).toBe('Rożne: parzysta liczba');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'dnb'), '1', null, m)).toBe('Lech: zakład bez remisu');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'kazda_pow'), 'tak', 1.5, m)).toBe('Obie drużyny powyżej 1,5 gola: tak');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'multi'), '2-3', null, m)).toBe('Gole: 2–3');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'polowa_mecz'), 'X/1', null, m)).toBe('Połowa/mecz: X/1');
    expect(nazwaZdarzenia(r('gole', 'mecz', 'suma', 'ktora_polowa'), '2p', null, m)).toBe('Więcej goli w 2. połowie');
  });
  it('grupa rynku do filtrów', () => {
    expect(grupaRynku(r('gole', 'mecz', 'suma', '1x2'))).toBe('wynik');
    expect(grupaRynku(r('gole', 'mecz', 'suma', 'handicap_azj'))).toBe('wynik');
    expect(grupaRynku(r('gole', 'mecz', 'suma', 'ou'))).toBe('gole');
    expect(grupaRynku(r('gole', 'mecz', 'suma', 'btts'))).toBe('gole');
    expect(grupaRynku(r('rozne', 'mecz', 'suma', 'ou'))).toBe('rozne');
    expect(grupaRynku(r('czerwone', 'mecz', 'suma', 'ou'))).toBe('kartki');
    expect(grupaRynku(r('celne', 'mecz', 'suma', 'ou'))).toBe('strzaly');
    expect(grupaRynku(r('faule', 'mecz', 'suma', 'ou'))).toBe('inne');
  });
});

describe('celNaEkranie', () => {
  it('cele i przedziały kursu z kropką, zapis w bramce bez zmian', async () => {
    const { celNaEkranie } = await import('./format');
    expect(celNaEkranie('~2,5')).toBe('~2.5');
    expect(celNaEkranie('~5')).toBe('~5');
    expect(celNaEkranie('2,5–3,5')).toBe('2.5–3.5');
    expect(celNaEkranie('100+')).toBe('100+');
  });
});
