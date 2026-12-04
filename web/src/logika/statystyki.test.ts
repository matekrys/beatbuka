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
  it('24 wiersze, braki, szansa zapowiedziana i faktyczna z rozliczonych', () => {
    const w = policzKombinacje([ka('wygrany', 3, 'stat', 0.7, 0.4), ka('przegrany', 2.6, 'stat', 0.7, 0.3), ka('otwarty', 3.2, 'stat', 0.7, 0.5), ka('wygrany', 4, 'pokrycia', 0.9, 0.6, '3,5–5')], [{ przedzial: '100+', model: 'stat', prog: 0.9 }], '0');
    expect(w).toHaveLength(24);
    expect(w[0]).toMatchObject({ przedzial: '2,5–3,5', model: 'stat', prog: 0.7, kupony: 3, rozliczone: 2, otwarte: 1, bilans: 1, roi: 0.5, sredniKurs: 2.93, szansaZapowiedziana: 0.35, szansaFaktyczna: 0.5 });
    expect(w.find((x) => x.przedzial === '100+' && x.model === 'stat' && x.prog === 0.9)).toMatchObject({ kupony: 0, braki: 1, skutecznosc: null });
    expect(w.find((x) => x.przedzial === '3,5–5' && x.model === 'pokrycia' && x.prog === 0.9)!.wygrane).toBe(1);
  });
  it('filtr kombinacji', () => {
    const x = ka('wygrany', 3, 'stat', 0.8, 0.4);
    expect(wKombinacji(x, { model: 'stat', prog: 0.8 })).toBe(true);
    expect(wKombinacji(x, { prog: 0.7 })).toBe(false);
    expect(wKombinacji(x, {})).toBe(true);
  });
});
