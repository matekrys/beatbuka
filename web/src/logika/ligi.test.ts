import { describe, expect, it } from 'vitest';
import { skrotLigi, skrotMeczu } from './ligi';

const d = (g: string, a: string, gw = true, aw = true) => ({
  g: { w_historii: gw, grupa: { id: g, nazwa: g }, zrodla: [] },
  a: { w_historii: aw, grupa: { id: a, nazwa: a }, zrodla: [] },
  liczony_jak: null, korekta_sily_lig: false, opis: '',
});

describe('skróty lig', () => {
  it('znane ligi mają stałe skróty', () => {
    expect(skrotLigi('niemcy-2')).toBe('2. BL');
    expect(skrotLigi('anglia-1')).toBe('PL');
    expect(skrotLigi('polska-1')).toBe('Ekstraklasa');
  });
  it('drużyna spoza naszych lig i bez historii', () => {
    expect(skrotLigi('puchar-hiszpania')).toBe('brak danych');
    expect(skrotLigi('uefa')).toBe('brak danych');
  });
  it('dopisek tylko w pucharach i UEFA', () => {
    expect(skrotMeczu('puchar-niemcy', d('niemcy-2', 'niemcy-1'))).toBe('2. BL vs BL');
    expect(skrotMeczu('uefa-lm', d('anglia-1', 'hiszpania-1'))).toBe('PL vs LaLiga');
    expect(skrotMeczu('puchar-hiszpania', d('puchar-hiszpania', 'hiszpania-1', false))).toBe('brak danych vs LaLiga');
    expect(skrotMeczu('niemcy-1', d('niemcy-1', 'niemcy-1'))).toBeNull();
    expect(skrotMeczu('puchar-niemcy', null)).toBeNull();
  });
});
