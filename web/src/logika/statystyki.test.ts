import { describe, expect, it } from 'vitest';
import { policzKombinacje, policzStatystyki, wKombinacji, wyplata } from './statystyki';
import type { KuponZapisany } from '../bramka/typy';

const k = (status: KuponZapisany['status'], kurs: number, podatek: number, zagrany = true, dzien = '2026-11-20', przedzial = '2,5–3,5'): KuponZapisany => ({
  id: Math.random().toString(), utworzono: `${dzien}T10:00:00Z`, kto: 'Ty', przedzial, kurs, stawka: 1, podatek, zagrany, status, wyplata: null,
  zdarzenia: [{ mecz: 'A – B', nazwa: 'Rożne pow. 8,5', kurs: 1.5, pewnosc: 0.75, status: status === 'wygrany' ? 'wygrany' : 'przegrany' }],
});

describe('statystyki historii', () => {
  it('wypłata wg trybu podatku', () => {
    expect(wyplata(k('wygrany', 3, 0.12), 'jak')).toBeCloseTo(2.64);
    expect(wyplata(k('wygrany', 3, 0.12), '0')).toBeCloseTo(3);
    expect(wyplata(k('wygrany', 3, 0), '12')).toBeCloseTo(2.64);
    expect(wyplata(k('zwrot', 3, 0.12), 'jak')).toBe(1);
    expect(wyplata(k('przegrany', 3, 0.12), 'jak')).toBe(0);
    expect(wyplata(k('otwarty', 3, 0.12), 'jak')).toBeNull();
  });
  it('bilans, ROI, skuteczność, serie, filtr zagranych', () => {
    const lista = [
      k('wygrany', 3, 0.12, true, '2026-11-20'),
      k('przegrany', 3, 0.12, true, '2026-11-21'),
      k('przegrany', 4, 0.12, true, '2026-11-22'),
      k('wygrany', 3, 0.12, false, '2026-11-23'), // tylko zapisany
      k('otwarty', 3, 0.12, true, '2026-11-24'),
    ];
    const s = policzStatystyki(lista, 'jak', 'zagrane');
    expect(s.kupony).toBe(4);
    expect(s.rozliczone).toBe(3);
    expect(s.wygrane).toBe(1);
    expect(s.stawki).toBe(3);
    expect(s.bilans).toBeCloseTo(2.64 - 3);
    expect(s.roi).toBeCloseTo((2.64 - 3) / 3);
    expect(s.serie).toEqual({ wygranych: 1, przegranych: 2 });
    expect(s.bilansWCzasie.map((x) => x.dzien)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22']);
    expect(policzStatystyki(lista, 'jak', 'wszystkie').kupony).toBe(5);
    expect(policzStatystyki(lista, 'jak', 'zapisane').kupony).toBe(1);
  });
  it('kalibracja grupuje pewność zdarzeń w kubełki co 10 pkt', () => {
    const s = policzStatystyki([k('wygrany', 3, 0), k('przegrany', 3, 0)], 'jak', 'wszystkie');
    expect(s.kalibracja).toEqual([{ pewnosc: 0.75, skutecznosc: 0.5, n: 2 }]);
  });
});

describe('kombinacje kuponów apki', () => {
  const ka = (status: KuponZapisany['status'], kurs: number, model: 'stat' | 'pokrycia', prog: number, szansa: number, przedzial = '2,5–3,5') => ({ ...k(status, kurs, 0, true, '2026-11-20', przedzial), model, prog, szansa });
  it('stare kombinacje (przedziały, bez wariantu) obok 90 nowych; braki, szansa zapowiedziana i faktyczna z rozliczonych', () => {
    const w = policzKombinacje([ka('wygrany', 3, 'stat', 0.7, 0.4), ka('przegrany', 2.6, 'stat', 0.7, 0.3), ka('otwarty', 3.2, 'stat', 0.7, 0.5), ka('wygrany', 4, 'pokrycia', 0.9, 0.6, '3,5–5')], [{ przedzial: '100+', model: 'stat', prog: 0.9 }], '0');
    expect(w).toHaveLength(93);
    expect(w.find((x) => x.przedzial === '2,5–3,5')).toMatchObject({ przedzial: '2,5–3,5', model: 'stat', prog: 0.7, wariant: null, kupony: 3, rozliczone: 2, otwarte: 1, bilans: 1, roi: 0.5, sredniKurs: 2.93, szansaZapowiedziana: 0.35, szansaFaktyczna: 0.5 });
    expect(w.find((x) => x.przedzial === '100+' && x.model === 'stat' && x.prog === 0.9)).toMatchObject({ kupony: 0, braki: 1, skutecznosc: null });
    expect(w.find((x) => x.przedzial === '3,5–5' && x.model === 'pokrycia' && x.prog === 0.9)!.wygrane).toBe(1);
  });
  it('90 kombinacji od 2026-12-11: wariant BetBuildera, miejsca sumują się albo zawężają, braki tylko przy najlepszym', () => {
    const n = (miejsce: number, wariantBb: 'dowolny' | 'tylko' | 'bez', status: KuponZapisany['status'] = 'wygrany') => ({ ...ka(status, 2.6, 'stat', 0.85, 0.4, '~2,5'), wariantBb, miejsce });
    const kupony = [n(0, 'dowolny'), n(1, 'dowolny', 'przegrany'), n(2, 'dowolny'), n(0, 'bez')];
    const braki = [{ przedzial: '~2,5', model: 'stat', prog: 0.85, wariant: 'tylko' }];
    const w = policzKombinacje(kupony, braki, '0');
    expect(w).toHaveLength(90);
    const r = (lista: typeof w, wariant: string) => lista.find((x) => x.przedzial === '~2,5' && x.model === 'stat' && x.prog === 0.85 && x.wariant === wariant)!;
    expect(r(w, 'dowolny')).toMatchObject({ kupony: 3, wygrane: 2, przegrane: 1 });
    expect(r(w, 'tylko')).toMatchObject({ kupony: 0, braki: 1 });
    const alt1 = policzKombinacje(kupony, braki, '0', 1);
    expect(r(alt1, 'dowolny')).toMatchObject({ kupony: 1, przegrane: 1 });
    expect(r(alt1, 'tylko')).toMatchObject({ braki: 0 });
    expect(wKombinacji(n(2, 'dowolny'), { wariant: 'dowolny', miejsce: 2 })).toBe(true);
    expect(wKombinacji(n(2, 'dowolny'), { miejsce: 0 })).toBe(false);
    expect(wKombinacji(ka('wygrany', 3, 'stat', 0.8, 0.4), { miejsce: 0 })).toBe(true); // stary kupon = najlepszy
  });
  it('filtr kombinacji', () => {
    const x = ka('wygrany', 3, 'stat', 0.8, 0.4);
    expect(wKombinacji(x, { model: 'stat', prog: 0.8 })).toBe(true);
    expect(wKombinacji(x, { prog: 0.7 })).toBe(false);
    expect(wKombinacji(x, {})).toBe(true);
  });
});
