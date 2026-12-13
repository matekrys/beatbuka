import { describe, expect, it } from 'vitest';
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bezDubli, bezNazwy, przygotuj, typZWiersza, KOLUMNY_DOMYSLNE } from './przygotuj-dane.mjs';

const PRZYKLAD = resolve(__dirname, '../../docs/kontrakty/przyklad');
const czytaj = (p) => JSON.parse(readFileSync(p, 'utf8'));

describe('przygotuj-dane (kontrakt Etapu 3)', () => {
  it('wiersz typu → obiekt, nieznane kolumny pomija', () => {
    const t = typZWiersza([704, 'pow', 9.5, 1.85, 1, 0.6, 1.667, 0.11, -0.023, 0.62, 0.59, 0, ['brak_rynku'], [3, 5, 6, 10, 3, 5, 2, 5, 5, 10, 2, 5, 1, 2], 'Rożne: powyżej 9,5', 'G 6/10', 'nowe'], [...KOLUMNY_DOMYSLNE, 'nowe_pole'], true);
    expect(t).toMatchObject({ rynek: 704, linia: 9.5, laczony: true, pewnosc: 0.6, value_12: -0.023, flagi: ['brak_rynku'], etykieta: 'Rożne: powyżej 9,5' });
    expect(t.pokrycia).toHaveLength(14);
    expect('nowe_pole' in t).toBe(false);
  });

  it('„nie wiadomo” (null albo brak pola betbuilder) nie daje etykiety BetBuilder', () => {
    for (const [betbuilder, oczek] of [[true, true], [false, false], [null, false], [undefined, false]]) {
      const kat = mkdtempSync(join(tmpdir(), 'bb-'));
      const we = join(kat, 'we');
      cpSync(PRZYKLAD, we, { recursive: true });
      const typy = czytaj(join(we, 'typy.json'));
      const c = typy.kolumny_typu.indexOf('combinable');
      typy.mecze[0].betbuilder = betbuilder;
      for (const t of typy.mecze[0].typy) t[c] = 1;
      writeFileSync(join(we, 'typy.json'), JSON.stringify(typy));
      const wy = join(kat, 'wy');
      mkdirSync(wy);
      przygotuj({ wejscie: we, wyjscie: wy, teraz: new Date('2026-12-02T08:00:00Z') });
      const ind = czytaj(join(wy, 'indeks.json'));
      expect(ind.typy.some((t) => t.laczony), String(betbuilder)).toBe(oczek);
      // strona odróżnia „nie ma na liście” od „nie wiadomo” (ostrzeżenie na własnym kuponie)
      expect(ind.mecze[0]).toMatchObject({ betbuilder: betbuilder ?? null, laczony_1x2: [oczek, oczek, oczek] });
      expect(czytaj(join(wy, 'kupony.json')).mecze[0].betbuilder).toBe(betbuilder ?? null);
      expect(czytaj(join(wy, 'mecz', '14828560.json')).typy.every((t) => t.laczony === oczek), String(betbuilder)).toBe(true);
    }
  });

  it('z typów modelu: indeks, plik meczu ze szczegółami, świeżość', () => {
    const kat = mkdtempSync(join(tmpdir(), 'bb-'));
    const we = join(kat, 'we');
    cpSync(PRZYKLAD, we, { recursive: true });
    const wy = join(kat, 'wy');
    mkdirSync(wy);
    const w = przygotuj({ wejscie: we, wyjscie: wy, teraz: new Date('2026-12-02T08:00:00Z') });
    expect(w).toMatchObject({ mecze: 1, szczegolow: 1, zrodlo: 'model' });
    const ind = czytaj(join(wy, 'indeks.json'));
    expect(ind.migawka_dzien).toBe('2026-12-01');
    expect(ind.mecze[0]).toMatchObject({ id: '14828560', kursy_1x2: [1.36, 5.4, 8.5] });
    expect(ind.typy.every((t) => t.kurs >= 1.15 && t.pewnosc != null)).toBe(true);
    const m = czytaj(join(wy, 'mecz', '14828560.json'));
    expect(m.szczegoly.forma.g.length).toBeGreaterThan(0);
    expect(m.szczegoly.statystyki.rozne.g.za).toBe(7.1);
    expect(m.typy.find((t) => t.pewnosc == null).flagi).toContain('brak_statystyk');
    const sw = czytaj(join(wy, 'swiezosc.json'));
    expect(sw.mecze[0]).toMatchObject({ id: '14828560', nazwa: 'Liverpool – Sunderland', sklady: false });
    const k = czytaj(join(wy, 'kupony.json'));
    expect(k).toMatchObject({ format: 1, zrodlo_typow: 'model' });
    expect(k.mecze[0]).toMatchObject({ id: '14828560' });
    expect(k.symulator.zmienne.length).toBeGreaterThan(0);
    // tylko zdarzenia dopuszczalne do kuponu: z pewnością, value ≥ −5%, bez podejrzane/brak_statystyk
    expect(k.zdarzenia.length).toBeGreaterThan(0);
    // model statystyczny (maska 1): z pewnością, value ≥ −5%, bez podejrzane/brak_statystyk; Model pokryć (maska 2): pewność pokryć ≥ 60%
    const stat = k.zdarzenia.filter((z) => (z[14] ?? 1) & 1);
    expect(stat.length).toBeGreaterThan(0);
    expect(stat.every((z) => z[6] != null && z[7] >= -0.05 && !z[8].includes('podejrzane') && !z[8].includes('brak_statystyk'))).toBe(true);
    expect(k.zdarzenia.filter((z) => z[14] & 2).every((z) => z[10] >= 0.6 && z[13].length === 12)).toBe(true);
    expect(k.zdarzenia.every((z) => (z[14] ?? 1) & 3)).toBe(true);
    // plik meczu ma pola Modelu pokryć
    expect(m.typy.some((t) => Array.isArray(t.pokrycia_okna) && t.pokrycia_okna.length === 12 && t.srednia_pokryc != null)).toBe(true);
    // rozbicie na drużyny (2026-12-04): pokrycia_gosp na stronie, część gospodarza int[10] w kupony.json
    expect(m.typy.some((t) => Array.isArray(t.pokrycia_gosp) && t.pokrycia_gosp.length === 4)).toBe(true);
    expect(k.zdarzenia.filter((z) => z[15]).every((z) => z[15].length === 10)).toBe(true);
  });

  it('nazwa bukmachera nie trafia do plików strony', () => {
    expect(bezNazwy('superbet')).toBe('oferta');
    expect(bezNazwy('Superbet: HTTP 503, brak oferty w Superbecie')).toBe('bukmacher: HTTP 503, brak oferty w bukmacher');
    expect(bezNazwy('Lech Poznań')).toBe('Lech Poznań');
    const kat = mkdtempSync(join(tmpdir(), 'bb-'));
    const we = join(kat, 'we');
    cpSync(PRZYKLAD, we, { recursive: true });
    const typy = czytaj(join(we, 'typy.json'));
    const i = typy.kolumny_typu.indexOf('zrodlo_kursu');
    expect(typy.mecze[0].typy.some((t) => t[i] === 'superbet')).toBe(true); // kontrakt modelu bez zmian
    const przebieg = existsSync(join(we, 'przebieg.json')) ? czytaj(join(we, 'przebieg.json')) : {};
    writeFileSync(join(we, 'przebieg.json'), JSON.stringify({ ...przebieg, superbet: { bledy: ['Superbet: HTTP 503'], betbuilder: { bledy: ['https://production-superbet-bmb.freetls.fastly.net: HTTP 503'] } } }));
    const wy = join(kat, 'wy');
    mkdirSync(wy);
    przygotuj({ wejscie: we, wyjscie: wy, teraz: new Date('2026-12-02T08:00:00Z') });
    for (const f of ['indeks.json', 'kupony.json', 'swiezosc.json', 'mecz/14828560.json']) expect(readFileSync(join(wy, f), 'utf8'), f).not.toMatch(/superbe[tc]/i);
    expect(czytaj(join(wy, 'indeks.json')).bledy).toEqual(['bukmacher: HTTP 503']);
    expect(czytaj(join(wy, 'mecz', '14828560.json')).typy.some((t) => t.zrodlo_kursu === 'oferta')).toBe(true);
  });

  it('bezDubli: „liczba goli” 0,5 i „strzeli gola” to jedno zdarzenie, zostaje lepszy kurs (błąd 2026-12-04)', () => {
    const rynki = { 544: { stat: 'gole', zakres: 'mecz', podmiot: 'g', typ: 'ou' }, 2528: { stat: 'gole', zakres: 'mecz', podmiot: 'g', typ: 'ou' } };
    const t = (rynek, wybor, linia, kurs) => ({ rynek, wybor, linia, kurs });
    const typy = [t(544, 'pow', 0.5, 1.21), t(544, 'pon', 0.5, 4.2), t(544, 'pow', 1.5, 1.9), t(2528, 'pow', 0.5, 1.21), t(2528, 'pon', 0.5, 4.3), t(9, 'pow', 0.5, 2)];
    expect(bezDubli(typy, rynki)).toEqual([t(544, 'pow', 0.5, 1.21), t(544, 'pow', 1.5, 1.9), t(2528, 'pon', 0.5, 4.3), t(9, 'pow', 0.5, 2)]);
  });

  it('zapas bez typy.json: pewność z kursu bez marży, bez szczegółów', () => {
    const kat = mkdtempSync(join(tmpdir(), 'bb-'));
    const we = join(kat, 'we');
    mkdirSync(we);
    writeFileSync(join(we, 'oferta.json'), JSON.stringify({
      format: 1, wygenerowano: '2026-12-01T10:00:00Z',
      rynki: { 547: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: '1x2' } },
      mecze: [{ sb_id: 1, liga: 'polska-1', start_utc: '2026-12-01T19:30:00Z', gospodarz: 'Lech', gosc: 'Legia', kursy: [[547, '1', null, 2.0, 1], [547, 'X', null, 3.5, 1], [547, '2', null, 3.8, 1]] }],
    }));
    const wy = join(kat, 'wy');
    mkdirSync(wy);
    expect(przygotuj({ wejscie: we, wyjscie: wy }).zrodlo).toBe('rynek');
    expect(czytaj(join(wy, 'kupony.json')).zdarzenia).toEqual([]);
    const m = czytaj(join(wy, 'mecz', '1.json'));
    expect(m.typy.reduce((a, t) => a + t.pewnosc, 0)).toBeCloseTo(1, 3);
    expect(m.typy[0].flagi).toEqual(['bez_modelu']);
    expect(m.typy[0].value_12).toBeCloseTo(m.typy[0].pewnosc * 2 * 0.88 - 1, 3);
    expect(m.szczegoly).toBeNull();
  });
});
