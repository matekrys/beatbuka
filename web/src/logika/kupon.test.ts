import { describe, expect, it } from 'vitest';
import { symuluj } from '../../../symulator/symulator.ts';
import wzorzec from '../../../symulator/wzorzec.json';
import {
  KUPON_PUSTY,
  MAKS_POZYCJI,
  bezWygaslych,
  czytajKupon,
  czytajStawke,
  grupyDoSprawdzenia,
  kluczPozycji,
  kursLaczny,
  mozliwaWygrana,
  naprawKupon,
  pozycjaZTypu,
  podsumuj,
  pozycja1x2,
  przelaczPozycje,
  sprzecznaWSymulacji,
  sprzecznaZ,
  stawkaPoprawna,
  usunPozycje,
  zapiszKupon,
  type PozycjaKuponu,
  type Symulacja,
} from './kupon';

const TERAZ = new Date('2026-12-11T12:00:00Z');
const R1X2 = { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: '1x2', grupa: 'wynik' };
const ROU = { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: 'ou', grupa: 'gole' };
const RROZNE = { stat: 'rozne', zakres: 'mecz', podmiot: 'suma', typ: 'ou', grupa: 'rozne' };

function poz(z: Partial<PozycjaKuponu> & { mecz?: string; rynek?: number; wybor?: string; linia?: number | null } = {}): PozycjaKuponu {
  const mecz = z.mecz ?? 'm1';
  const rynek = z.rynek ?? 547;
  const wybor = z.wybor ?? '1';
  const linia = z.linia === undefined ? null : z.linia;
  return {
    klucz: kluczPozycji(mecz, rynek, wybor, linia),
    mecz,
    rynek,
    wybor,
    linia,
    kurs: 2,
    nazwa: 'Zdarzenie',
    gospodarz: 'A',
    gosc: 'B',
    liga: 'polska-1',
    start_utc: '2026-12-11T18:00:00Z',
    r: R1X2,
    pewnosc: { stat: 0.5, pokrycia: 0.6 },
    pokrycie: [8, 10],
    ...z,
  };
}

describe('dodawanie i usuwanie', () => {
  it('dodaje, a drugi klik usuwa', () => {
    const a = poz();
    const r1 = przelaczPozycje([], a);
    expect(r1).toMatchObject({ dodano: true });
    expect(r1.lista).toHaveLength(1);
    const r2 = przelaczPozycje(r1.lista, a);
    expect(r2.dodano).toBe(false);
    expect(r2.lista).toHaveLength(0);
  });
  it('usuwa po kluczu', () => {
    const a = poz();
    const b = poz({ mecz: 'm2' });
    expect(usunPozycje([a, b], a.klucz)).toEqual([b]);
  });
  it('nie dodaje ponad limit pozycji', () => {
    const lista = Array.from({ length: MAKS_POZYCJI }, (_, i) => poz({ mecz: `m${i}` }));
    const r = przelaczPozycje(lista, poz({ mecz: 'nowy' }));
    expect(r).toMatchObject({ dodano: false, pelny: true });
    expect(r.lista).toBe(lista);
  });
});

describe('sprzeczności', () => {
  it('1 i 2 z jednego meczu: nie wchodzi, z komunikatem o pozycji', () => {
    const a = poz({ wybor: '1' });
    const r = przelaczPozycje([a], poz({ wybor: '2' }));
    expect(r.dodano).toBe(false);
    expect(r.sprzeczna).toBe(a);
  });
  it('powyżej i poniżej tej samej linii: sprzeczne', () => {
    const a = poz({ rynek: 1, r: ROU, wybor: 'pow', linia: 2.5 });
    expect(sprzecznaZ([a], poz({ rynek: 1, r: ROU, wybor: 'pon', linia: 2.5 }))).toBe(a);
  });
  it('1 i 2 z różnych meczów, gole i rożne z jednego meczu: dozwolone', () => {
    expect(sprzecznaZ([poz({ wybor: '1' })], poz({ mecz: 'm2', wybor: '2' }))).toBeNull();
    expect(sprzecznaZ([poz({ rynek: 1, r: ROU, wybor: 'pow', linia: 2.5 })], poz({ rynek: 2, r: RROZNE, wybor: 'pow', linia: 8.5 }))).toBeNull();
  });
});

describe('kurs i wygrana', () => {
  it('kurs łączny = iloczyn kursów', () => {
    expect(kursLaczny([poz({ kurs: 1.5 }), poz({ kurs: 2.2 })])).toBeCloseTo(3.3, 10);
    expect(kursLaczny([])).toBe(1);
  });
  it('możliwa wygrana z podatkiem 12%', () => {
    expect(mozliwaWygrana(10, 3.3)).toBeCloseTo(29.04, 10);
    expect(mozliwaWygrana(10, 3.3, 0)).toBeCloseTo(33, 10);
  });
  it('stawka: przecinek lub kropka, dwa miejsca, zakres 0,01–1000', () => {
    expect(czytajStawke('10,50')).toBe(10.5);
    expect(czytajStawke(' 20 ')).toBe(20);
    expect(czytajStawke('1.234')).toBeNull();
    expect(czytajStawke('abc')).toBeNull();
    expect(czytajStawke('')).toBeNull();
    expect(stawkaPoprawna(0)).toBe(false);
    expect(stawkaPoprawna(1000)).toBe(true);
    expect(stawkaPoprawna(1000.01)).toBe(false);
  });
});

describe('pewność kuponu', () => {
  const sym: Symulacja = { wspolne: null, mecze: {} };
  it('różne mecze: iloczyn pewności, korekta tylko w modelu statystycznym', () => {
    const lista = [poz({ mecz: 'm1', kurs: 1.6 }), poz({ mecz: 'm2', kurs: 1.7, pewnosc: { stat: 0.7, pokrycia: 0.9 } })];
    const korekta = { wersja: 1, data: '2026-12-01', przedzialy: [{ od: 1, do: null, wspolczynnik: 0.9 }] };
    const s = podsumuj(lista, 'stat', sym, korekta);
    expect(s.szansaSurowa).toBeCloseTo(0.35, 10);
    expect(s.szansa).toBeCloseTo(0.315, 10);
    expect(s.kurs).toBeCloseTo(2.72, 10);
    expect(s.orientacyjny).toBe(false);
    expect(podsumuj(lista, 'pokrycia', sym, korekta).szansa).toBeCloseTo(0.54, 10);
  });
  it('brak pewności w modelu: pewność kuponu nieznana', () => {
    const s = podsumuj([poz({ pewnosc: { stat: 0.5, pokrycia: null } })], 'pokrycia', sym);
    expect(s.szansa).toBeNull();
  });
  it('BetBuilder bez rozkładów meczu: iloczyn, oznaczony jako bez korekty', () => {
    const lista = [poz({ rynek: 1, r: ROU, wybor: 'pow', linia: 1.5 }), poz({ rynek: 2, r: RROZNE, wybor: 'pow', linia: 8.5 })];
    const s = podsumuj(lista, 'stat', sym);
    expect(s.bezKorekty).toBe(true);
    expect(s.szansa).toBeCloseTo(0.25, 10);
  });

  // mecz z rozkładami z wzorca symulatora (Etap 3): zależność goli i rożnych z próbki
  const w = wzorzec as unknown as { wspolne: NonNullable<Symulacja['wspolne']>; mecz: NonNullable<Symulacja['mecze'][string]> };
  const zSym: Symulacja = { wspolne: w.wspolne, mecze: { m1: w.mecz } };
  it('BetBuilder z symulacją: korekta zależności i kurs orientacyjny, sprzeczność wykryta', () => {
    const pow = poz({ rynek: 1, r: ROU, wybor: 'pow', linia: 1.5, kurs: 1.3, pewnosc: { stat: 0.75, pokrycia: 0.8 } });
    const pow3 = poz({ rynek: 3, r: { ...ROU, podmiot: 'g' }, wybor: 'pow', linia: 0.5, kurs: 1.25, pewnosc: { stat: 0.8, pokrycia: 0.8 } });
    const s = podsumuj([pow, pow3], 'stat', zSym);
    expect(s.bezKorekty).toBe(false);
    expect(s.grupy[0]!.betbuilder).toBe(true);
    // gole gospodarza i gole w meczu są dodatnio zależne: szansa wyższa niż iloczyn, kurs orientacyjny niższy
    expect(s.szansaSurowa!).toBeGreaterThan(0.75 * 0.8);
    expect(s.kurs).toBeLessThan(1.3 * 1.25);
    expect(s.orientacyjny).toBe(true);
    const pon = poz({ rynek: 4, r: { ...ROU, zakres: 'mecz' }, wybor: 'pon', linia: 0.5, kurs: 9, pewnosc: { stat: 0.08, pokrycia: 0.1 } });
    expect(sprzecznaWSymulacji([pow3], pon, zSym)).toBe(true);
  });
  it('symulator z wzorca liczy się w ogóle (sanity)', () => {
    expect(symuluj(zSym.mecze.m1!, zSym.wspolne!, 64, 1)).toHaveLength(64);
  });
});

describe('BetBuilder na własnym kuponie: co da się połączyć i jaki jest łączny kurs', () => {
  const sym: Symulacja = { wspolne: null, mecze: {} };
  const a = poz({ rynek: 1, r: ROU, wybor: 'pow', linia: 1.5, nazwa: 'Gole', laczony: true });
  const b = poz({ rynek: 2, r: RROZNE, wybor: 'pow', linia: 8.5, nazwa: 'Rożne', laczony: true });
  const klucz = 'm1#1|pow|1.5&2|pow|8.5';

  it('zdarzenie spoza listy: wskazane, nie zablokowane i bez pytania o kurs', () => {
    const zle = { ...b, laczony: false };
    expect(przelaczPozycje([a], zle).dodano).toBe(true);
    const s = podsumuj([a, zle], 'stat', sym);
    expect(s.grupy[0]!.przeszkoda).toEqual({ powod: 'spoza', pozycje: [zle] });
    expect(s.orientacyjny).toBe(true);
    expect(grupyDoSprawdzenia(s)).toEqual([]);
    // z różnych meczów nie ma czego łączyć
    expect(podsumuj([a, { ...zle, mecz: 'm2' }], 'stat', sym).grupy.some((g) => g.przeszkoda)).toBe(false);
  });
  it('lista nieznana (także stary zapis kuponu): „nie wiadomo”, ale kurs można sprawdzić', () => {
    const { laczony: _, ...stara } = b;
    const s = podsumuj([a, stara], 'stat', sym);
    expect(s.grupy[0]!.przeszkoda).toEqual({ powod: 'niewiadomo' });
    expect(grupyDoSprawdzenia(s).map((g) => g.klucz)).toEqual([klucz]);
    expect(podsumuj([a, stara], 'stat', sym, null, new Map([[klucz, { kurs: 3 }]])).grupy[0]!.przeszkoda).toBeUndefined();
  });
  it('sprawdzony kurs zastępuje orientacyjny, szansa bez zmian', () => {
    const przed = podsumuj([a, b], 'stat', sym);
    const po = podsumuj([a, b], 'stat', sym, null, new Map([[klucz, { kurs: 3.4 }]]));
    expect(przed.orientacyjny).toBe(true);
    expect(po).toMatchObject({ kurs: 3.4, orientacyjny: false, szansa: przed.szansa });
  });
  it('zestaw niedostępny: ostrzeżenie, nigdy kurs 1', () => {
    const s = podsumuj([a, b], 'stat', sym, null, new Map([[klucz, { zablokowana: true as const }]]));
    expect(s.grupy[0]!.przeszkoda).toEqual({ powod: 'zestaw' });
    expect(s.kurs).toBeCloseTo(4, 10);
    expect(s.orientacyjny).toBe(true);
  });
  it('pozycja wie z danych, czy jest na liście; bez listy meczu = nie wiadomo', () => {
    const rynki = { 547: { ...R1X2, nazwa: '1X2' } } as never;
    const m = { id: 'm1', gospodarz: 'A', gosc: 'B', liga: 'polska-1', start_utc: '2026-12-11T18:00:00Z', kursy_1x2: [2, 3, 4], pewnosci_1x2: [0.5, 0.2, 0.3], dane: null, oczekiwane: {}, laczony_1x2: [true, false, true] } as never as Parameters<typeof pozycja1x2>[0];
    expect(pozycja1x2({ ...m, betbuilder: true }, '1', rynki)!.laczony).toBe(true);
    expect(pozycja1x2({ ...m, betbuilder: true }, 'X', rynki)!.laczony).toBe(false);
    expect(pozycja1x2(m, '1', rynki)!.laczony).toBeNull();
  });
  it('pamięć przeglądarki zachowuje tylko true i false', () => {
    const z = naprawKupon({ wersja: 1, pozycje: [a, { ...b, laczony: 'tak' }] }, TERAZ);
    expect(z.pozycje.map((p) => p.laczony)).toEqual([true, undefined]);
  });
});

describe('pamięć przeglądarki', () => {
  const magazyn = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  it('zapis i odczyt', () => {
    const s = magazyn();
    const k = { wersja: 1 as const, pozycje: [poz()], stawka: '20' };
    zapiszKupon(s, 'x', k);
    expect(czytajKupon(s, 'x', TERAZ)).toEqual(k);
  });
  it('wygasłe mecze usuwane przy odczycie', () => {
    const s = magazyn();
    zapiszKupon(s, 'x', { wersja: 1, pozycje: [poz(), poz({ mecz: 'stary', start_utc: '2026-12-11T11:00:00Z' })], stawka: '10' });
    expect(czytajKupon(s, 'x', TERAZ).pozycje.map((p) => p.mecz)).toEqual(['m1']);
    expect(bezWygaslych([poz()], new Date('2026-12-11T19:00:00Z'))).toEqual([]);
  });
  it('uszkodzony wpis, zły format i błąd pamięci: pusty kupon', () => {
    const s = magazyn();
    s.m.set('x', '{nie json');
    expect(czytajKupon(s, 'x', TERAZ)).toEqual(KUPON_PUSTY);
    expect(naprawKupon({ wersja: 2, pozycje: [poz()] }, TERAZ)).toEqual(KUPON_PUSTY);
    const zepsuty = { getItem: () => { throw new Error('SecurityError'); } };
    expect(czytajKupon(zepsuty, 'x', TERAZ)).toEqual(KUPON_PUSTY);
    expect(() => zapiszKupon({ setItem: () => { throw new Error('QuotaExceeded'); } }, 'x', KUPON_PUSTY)).not.toThrow();
  });
  it('niekompletne pozycje, duplikaty i sprzeczności wypadają', () => {
    const a = poz();
    const k = naprawKupon({ wersja: 1, stawka: '5', pozycje: [a, { ...a }, poz({ wybor: '2' }), { mecz: 'x' }, { ...poz({ mecz: 'm3' }), kurs: 'abc' }] }, TERAZ);
    expect(k.pozycje).toEqual([a]);
    expect(k.stawka).toBe('5');
  });
});

describe('okna pokryć w pozycji (rozwijana pewność jak na kartach Kuponów)', () => {
  const OKNA = [8, 10, 15, 20, 4, 5, 9, 10, 2, 3, 6, 8];
  it('pozycja ze zdarzenia ma okna i część gospodarza', () => {
    const t = { rynek: 7, wybor: 'pow', linia: 8.5, kurs: 1.5, laczony: false, pewnosc: 0.8, uczciwy: null, value: null, value_12: null, p_model: null, p_rynek: null, zwrot: 0, flagi: [], etykieta: '', opis: '',
      pokrycia: [4, 5, 8, 10, 2, 3, 4, 5, 7, 10, 2, 2, 0, 0], pokrycia_gosp: [4, 10, 3, 4], pokrycia_okna: OKNA } as never;
    const m = { id: 'm1', gospodarz: 'A', gosc: 'B', liga: 'polska-1', start_utc: '2026-12-11T18:00:00Z' };
    const p = pozycjaZTypu(t, m, { 7: { stat: 'rozne', zakres: 'mecz', podmiot: 'suma', typ: 'ou' } } as never)!;
    expect(p.okna).toEqual(OKNA);
    expect(p.oknaGosp).toEqual([4, 5, 8, 10, 2, 3, 4, 10, 3, 4]);
  });
  it('okna przechodzą przez pamięć przeglądarki, błędne wypadają, stary zapis bez okien zostaje', () => {
    const z = naprawKupon({ wersja: 1, stawka: '5', pozycje: [{ ...poz(), okna: OKNA, oknaGosp: [1, 2, 3, 4, 5, 6, -1, -1, -1, -1] }] }, TERAZ);
    expect(z.pozycje[0]!.okna).toEqual(OKNA);
    expect(z.pozycje[0]!.oknaGosp).toHaveLength(10);
    expect(naprawKupon({ wersja: 1, pozycje: [{ ...poz(), okna: [1, 'x'] }] }, TERAZ).pozycje[0]!.okna ?? null).toBeNull();
    expect(naprawKupon({ wersja: 1, pozycje: [poz()] }, TERAZ).pozycje).toHaveLength(1);
  });
});
