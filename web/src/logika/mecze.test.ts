import { describe, expect, it } from 'vitest';
import type { Indeks, MeczNaglowek, TypWIndeksie } from '../typy';
import { FILTRY_DOMYSLNE, type Filtry } from './filtry';
import { filtrujMecze, grupujPoLidze, krajILiga, maPokrycie, menuLig, najlepszeZdarzenie, pasujeFiltr, szukajMeczow, terminarz, wierszeMeczow, type WierszMeczu } from './mecze';
import { dzienPL } from './format';

const mecz = (id: string, liga: string, start: string, g = 'Lech', a = 'Legia'): MeczNaglowek => ({
  id, liga, start_utc: start, gospodarz: g, gosc: a, kursy_1x2: [2.1, 3.4, 3.2], pewnosci_1x2: [0.45, 0.27, 0.28], dane: null, oczekiwane: {}, typow: 40,
});
const typ = (mecz: string, z: Partial<TypWIndeksie>): TypWIndeksie => ({
  mecz, rynek: 1, wybor: 'pow', linia: 0.5, kurs: 1.3, laczony: false, pewnosc: 0.82, uczciwy: null, value: 0, value_12: 0, p_model: null, p_rynek: null,
  zwrot: 0, flagi: [], pokrycia: [4, 5, 8, 10, 4, 5, 4, 5, 8, 10, 4, 5, 3, 3], etykieta: 'Gole: powyżej 0,5', opis: '', pokrycia_okna: [9, 10, 17, 20, 8, 10, 16, 20, 3, 3, 15, 20], ...z,
});
const TERAZ = new Date('2026-12-11T12:00:00Z');
const ind = (mecze: MeczNaglowek[], typy: TypWIndeksie[]): Indeks => ({
  format: 1, wygenerowano: '', dane_utc: '', migawka_dzien: null, zrodlo_typow: 'model', model: null,
  ligi: { 'polska-1': { nazwa: 'Polska – Ekstraklasa', statystyki: false }, 'anglia-1': { nazwa: 'Anglia – Premier League', statystyki: true }, 'belgia-1': { nazwa: 'Belgia – Pro League', statystyki: true }, 'uefa-cl': { nazwa: 'Liga Mistrzów', statystyki: true } },
  rynki: {}, mecze, typy, bledy: [],
});

describe('najlepsze zdarzenie meczu (insight)', () => {
  const m = mecz('1', 'polska-1', '2026-12-11T18:00:00Z');
  it('najwyższa pewność, przy remisie wyższy kurs; pokrycie Forma 5', () => {
    const i = najlepszeZdarzenie([typ('1', { pewnosc: 0.85, kurs: 1.2 }), typ('1', { pewnosc: 0.85, kurs: 1.4, etykieta: 'B' }), typ('1', { pewnosc: 0.81 })], ind([m], []), m, 'stat');
    expect(i?.nazwa).toBe('B');
    expect(i?.pokrycie).toEqual([9, 10]);
  });
  it('bez kontroli rynkiem, podejrzane, poniżej min. kursu, ze zwrotem i bez historii odpadają', () => {
    const i = najlepszeZdarzenie([
      typ('1', { pewnosc: 0.95, flagi: ['brak_rynku'] }),
      typ('1', { pewnosc: 0.94, flagi: ['podejrzane'] }),
      typ('1', { pewnosc: 0.93, kurs: 1.1 }),
      typ('1', { pewnosc: 0.92, zwrot: 0.1 }),
      typ('1', { pewnosc: 0.91, pokrycia: [1, 1, 2, 2, 1, 1, 1, 1, 2, 2, 1, 1, 0, 0] }), // bez historii obu drużyn (≥ 5 z 10)
      typ('1', { pewnosc: 0.83, etykieta: 'OK' }),
    ], ind([m], []), m, 'stat');
    expect(i?.nazwa).toBe('OK');
  });
  it('ukryty, gdy najlepsze ma pewność poniżej 80%', () => {
    expect(najlepszeZdarzenie([typ('1', { pewnosc: 0.79 })], ind([m], []), m, 'stat')).toBeNull();
  });
  it('model „Same pokrycia” bierze pewność pokryć', () => {
    const i = najlepszeZdarzenie([typ('1', { pewnosc: 0.5, pewnosc_pokrycia: 0.9 })], ind([m], []), m, 'pokrycia');
    expect(i?.pewnosc).toBe(0.9);
  });
});

describe('lista meczów', () => {
  const mecze = [
    mecz('1', 'polska-1', '2026-12-11T18:00:00Z'),
    mecz('2', 'anglia-1', '2026-12-12T15:00:00Z', 'Fulham', 'Brentford'),
    mecz('3', 'anglia-1', '2026-12-11T10:00:00Z'), // już się zaczął
    mecz('4', 'uefa-cl', '2026-12-12T20:00:00Z', 'Real', 'Bayern'),
  ];
  const typy = [typ('1', { laczony: true }), typ('2', { pewnosc: 0.81, pokrycia_okna: [6, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] })];
  const w = wierszeMeczow(ind(mecze, typy), 'stat', TERAZ);
  it('bez meczów rozpoczętych, w kolejności startu; „+N” bez kursów 1X2', () => {
    expect(w.map((x) => x.m.id)).toEqual(['1', '2', '4']);
    expect(w[0]!.wiecej).toBe(37);
  });
  it('filtry: BetBuilder i Pokrycie ≥ 80% (6/10 nie przechodzi)', () => {
    expect(w.filter((x) => pasujeFiltr(x, 'betbuilder')).map((x) => x.m.id)).toEqual(['1']);
    expect(w.filter(maPokrycie).map((x) => x.m.id)).toEqual(['1']);
    expect(w[1]!.insight?.pokrycie).toEqual([6, 10]);
  });
  it('menu lig: Polska i Anglia najpierw, puchary bez kraju na końcu', () => {
    const menu = menuLig(ind(mecze, typy), w);
    expect(menu.map((k) => k.kraj)).toEqual(['Polska', 'Anglia', 'Inne']);
    expect(menu[1]!.ligi[0]).toMatchObject({ id: 'anglia-1', nazwa: 'Premier League', n: 1 });
    expect(grupujPoLidze(w, menu).map((g) => g.liga.id)).toEqual(['polska-1', 'anglia-1', 'uefa-cl']);
  });
  it('kraj i liga z nazwy', () => {
    expect(krajILiga('Niemcy – 2. Bundesliga')).toEqual({ kraj: 'Niemcy', liga: '2. Bundesliga' });
    expect(krajILiga('Liga Mistrzów')).toEqual({ kraj: 'Inne', liga: 'Liga Mistrzów' });
  });
  it('wyszukiwarka: drużyna bez polskich znaków, liga, bez rozpoczętych', () => {
    expect(szukajMeczow(ind(mecze, typy), 'fulham', TERAZ).map((m) => m.id)).toEqual(['2']);
    expect(szukajMeczow(ind(mecze, typy), 'premier', TERAZ).map((m) => m.id)).toEqual(['2']);
    expect(szukajMeczow(ind(mecze, typy), 'lech', TERAZ).map((m) => m.id)).toEqual(['1']);
    expect(szukajMeczow(ind(mecze, typy), '  ', TERAZ)).toEqual([]);
  });
});

describe('filtry listy meczów (te same co na Pokryciach)', () => {
  const mecze = [
    mecz('1', 'polska-1', '2026-12-11T18:00:00Z'),
    mecz('2', 'anglia-1', '2026-12-12T15:00:00Z', 'Fulham', 'Brentford'),
    mecz('bez', 'anglia-1', '2026-12-12T16:00:00Z', 'Everton', 'Leeds'), // bez zdarzeń
    mecz('daleki', 'uefa-cl', '2026-12-20T20:00:00Z', 'Real', 'Bayern'),
  ];
  const typy = [
    typ('1', { rynek: 1, pewnosc: 0.95, kurs: 1.2, value: 0.14, etykieta: 'Gole' }),
    typ('1', { rynek: 2, pewnosc: 0.85, kurs: 1.5, value: 0.27, etykieta: 'Rożne' }),
    typ('2', { rynek: 1, pewnosc: 0.81, kurs: 1.2, value: -0.03, etykieta: 'Gole' }),
    typ('daleki', { rynek: 1, pewnosc: 0.9 }),
  ];
  const dane = { ...ind(mecze, typy), rynki: { 1: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: 'ou' }, 2: { stat: 'rozne', zakres: 'mecz', podmiot: 'suma', typ: 'ou' } } } as unknown as Indeks;
  const w = wierszeMeczow(dane, 'stat', TERAZ);
  const po = (z: Partial<Filtry> = {}, o: { szukaj?: string; bezLig?: boolean } = {}) => filtrujMecze(dane, w, { ...FILTRY_DOMYSLNE, ...z }, 'stat', { teraz: TERAZ, ...o });
  const id = (x: WierszMeczu[]) => x.map((y) => y.m.id);

  it('filtry domyślne: wszystkie mecze z 72 h, także bez zdarzeń', () => expect(id(po())).toEqual(['1', '2', 'bez']));
  it('okres: dziś i „Wszystkie” (dalej niż 72 h)', () => {
    expect(id(po({ okno: 'dzis' }))).toEqual(['1']);
    expect(id(po({ okno: 'wszystkie' }))).toEqual(['1', '2', 'bez', 'daleki']);
  });
  it('mecz zostaje, gdy co najmniej jedno zdarzenie spełnia wszystkie filtry naraz', () => {
    expect(id(po({ minPewnosc: 0.8 }))).toEqual(['1', '2']);
    expect(id(po({ tylkoValue: true }))).toEqual(['1']);
    expect(id(po({ grupy: ['rozne'] }))).toEqual(['1']);
    expect(id(po({ minKurs: 1.4 }))).toEqual(['1']);
    expect(id(po({ minKurs: 1.4, minPewnosc: 0.9 }))).toEqual([]); // 1,50 ma 85%, a 95% ma kurs 1,20
  });
  it('„Najlepsze pokrycie” tylko ze zdarzeń po filtrach', () => {
    expect(po()[0]!.insight?.pewnosc).toBe(0.95);
    expect(po({ grupy: ['rozne'] })[0]!.insight?.pewnosc).toBe(0.85);
    expect(po({ minKurs: 1.4 })[0]!.insight?.kurs).toBe(1.5);
  });
  it('ligi; w widoku jednej ligi filtr lig nie działa', () => {
    expect(id(po({ ligi: ['polska-1'] }))).toEqual(['1']);
    expect(id(po({ ligi: ['polska-1'] }, { bezLig: true }))).toEqual(['1', '2', 'bez']);
  });
  it('szukajka: drużyna (także meczu bez zdarzeń)', () => {
    expect(id(po({}, { szukaj: 'everton' }))).toEqual(['bez']);
    expect(id(po({ minPewnosc: 0.8 }, { szukaj: 'everton' }))).toEqual([]);
    expect(id(po({}, { szukaj: 'fulham' }))).toEqual(['2']);
  });
});

describe('terminarz', () => {
  const w = (id: string, start: string, gospodarz = id) =>
    ({ m: { id, start_utc: start, gospodarz }, dzien: dzienPL(start) }) as unknown as WierszMeczu;
  const lista = [w('c', '2026-12-12T18:00:00Z'), w('a', '2026-12-11T17:00:00Z'), w('b2', '2026-12-11T19:00:00Z', 'Zagłębie'), w('b1', '2026-12-11T19:00:00Z', 'Arka')];
  it('rosnąco: dni i godziny od najwcześniejszych, nagłówki dni', () => {
    const t = terminarz(lista, 'rosnaco');
    expect(t.map((d) => d.dzien)).toEqual(['2026-12-11', '2026-12-12']);
    expect(t[0]!.mecze.map((x) => x.m.id)).toEqual(['a', 'b1', 'b2']);
  });
  it('malejąco: od najpóźniejszych, ta sama godzina alfabetycznie', () => {
    const t = terminarz(lista, 'malejaco');
    expect(t.map((d) => d.dzien)).toEqual(['2026-12-12', '2026-12-11']);
    expect(t[1]!.mecze.map((x) => x.m.id)).toEqual(['b1', 'b2', 'a']);
  });
  it('mecz po północy w Polsce trafia do następnego dnia', () => {
    const t = terminarz([w('n', '2026-12-11T23:30:00Z')]);
    expect(t[0]!.dzien).toBe('2026-12-12');
  });
});
