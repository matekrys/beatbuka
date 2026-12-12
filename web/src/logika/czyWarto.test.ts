import { describe, expect, it } from 'vitest';
import { czyWarto, PROGI_DOMYSLNE } from './czyWarto';

const T = (s: string) => new Date(s);
const baza = { migawkaDzien: '2026-12-01', mecze: [], progi: PROGI_DOMYSLNE };

describe('czy warto odświeżyć', () => {
  it('dane młodsze niż 30 min: nie warto, bez zużycia limitu', () => {
    const w = czyWarto({ ...baza, teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T16:45:00Z' });
    expect(w.werdykt).toBe('nie_warto');
    expect(w.zuzyjeLimit).toBe(false);
    expect(w.powody[0]).toContain('15 min');
  });

  it('ponad 3 h od odświeżenia: warto', () => {
    const w = czyWarto({ ...baza, teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T13:30:00Z' });
    expect(w.werdykt).toBe('warto');
    expect(w.powody.join(' ')).toContain('3 h');
  });

  it('mecz w ciągu 90 min bez pobranych składów: warto', () => {
    const w = czyWarto({
      ...baza, teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T16:00:00Z',
      mecze: [{ nazwa: 'Lech – Legia', start_utc: '2026-12-01T18:15:00Z', sklady: false }],
    });
    expect(w.werdykt).toBe('warto');
    expect(w.powody.join(' ')).toContain('Lech – Legia');
  });

  it('składy już pobrane albo mecz za daleko: nie liczy się', () => {
    const w = czyWarto({
      ...baza, teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T16:00:00Z',
      mecze: [
        { nazwa: 'A – B', start_utc: '2026-12-01T18:00:00Z', sklady: true },
        { nazwa: 'Lech – Legia', start_utc: '2026-12-01T19:30:00Z', sklady: false },
      ],
    });
    expect(w.werdykt).toBe('mozna');
    // składy ok. 60 min przed meczem: 19:30 UTC = 20:30 PL → warto po 19:30
    expect(w.kiedy).toEqual({ godzina: '19:30', powod: 'składy: Lech – Legia' });
  });

  it('po północy dane z poprzedniego dnia: warto', () => {
    const w = czyWarto({ ...baza, migawkaDzien: '2026-12-02', teraz: T('2026-12-01T23:30:00Z'), ostatnie: '2026-12-01T22:30:00Z' });
    expect(w.werdykt).toBe('warto');
    expect(w.powody.join(' ')).toContain('poprzedniego dnia');
  });

  it('brak dzisiejszej migawki kursów: warto', () => {
    const w = czyWarto({ ...baza, migawkaDzien: '2026-11-30', teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T16:00:00Z' });
    expect(w.werdykt).toBe('warto');
    expect(w.powody.join(' ')).toContain('kursów porównawczych');
  });

  it('można: najbliższy dobry moment to upływ 3 h, gdy brak meczów', () => {
    const w = czyWarto({ ...baza, teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T16:00:00Z' });
    expect(w.werdykt).toBe('mozna');
    expect(w.zuzyjeLimit).toBe(true);
    expect(w.kiedy).toEqual({ godzina: '20:00', powod: 'dane osiągną 3 h' });
  });

  it('progi z ustawień admina', () => {
    const w = czyWarto({ ...baza, progi: { stareMin: 60, skladyMin: 90, swiezeMin: 10 }, teraz: T('2026-12-01T17:00:00Z'), ostatnie: '2026-12-01T15:50:00Z' });
    expect(w.werdykt).toBe('warto');
  });
});
