import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { przygotuj, wczytajLigi } from './przygotuj-dane.mjs';

const NAG = 'data,start_utc,liga,sezon,gospodarz,gosc,zrodlo,apif_id,apif_gid,apif_aid,gole_g,gole_a,gole_g_1p,gole_a_1p,rozne_g,rozne_a';

function srodowisko() {
  const kat = mkdtempSync(join(tmpdir(), 'bb-'));
  const we = join(kat, 'we');
  const hist = join(kat, 'hist', 'polska-1');
  mkdirSync(we, { recursive: true });
  mkdirSync(hist, { recursive: true });
  const wiersze = [
    '2026-11-01,,polska-1,2627,Lech,Wisla,fd,,,,2,0,1,0,7,3',
    '2026-11-08,,polska-1,2627,Legia,Lech,fd,,,,1,1,0,0,4,6',
    '2026-11-15,,polska-1,2627,Lech,Legia,fd,,,,3,1,2,0,8,5',
    '2026-11-22,,polska-1,2627,Legia,Rakow,fd,,,,0,2,0,1,2,9',
  ];
  writeFileSync(join(hist, '2627.csv'), `﻿${NAG}\n${wiersze.join('\n')}\n`);
  writeFileSync(join(kat, 'ligi.toml'), '[[liga]]\nklucz = "polska-1"\nnazwa = "Polska – Ekstraklasa"\nstatystyki = "football-data"\n');
  writeFileSync(join(we, 'oferta.json'), JSON.stringify({
    format: 1, wygenerowano: '2026-12-01T10:00:00Z', okno_h: 72,
    rynki: { 547: { stat: 'gole', zakres: 'mecz', podmiot: 'suma', typ: '1x2' }, 704: { stat: 'rozne', zakres: 'mecz', podmiot: 'suma', typ: 'ou' } },
    mecze: [{
      sb_id: 1, liga: 'polska-1', start_utc: '2026-12-01T19:30:00Z', gospodarz: 'Lech Poznań', gosc: 'Legia Warszawa',
      dopasowania: { fd: { gospodarz: 'Lech', gosc: 'Legia' } },
      kursy: [[547, '1', null, 2.0, 1], [547, 'X', null, 3.5, 1], [547, '2', null, 3.8, 1], [704, 'pow', 8.5, 1.8, 0], [704, 'pon', 8.5, 1.95, 0]],
    }],
  }));
  writeFileSync(join(we, 'przebieg.json'), JSON.stringify({ czas_utc: '2026-12-01T10:00:00+00:00' }));
  return { kat, we, wy: join(kat, 'wy') };
}

describe('przygotuj-dane', () => {
  it('czyta nazwy lig z TOML', () => {
    const { kat } = srodowisko();
    expect(wczytajLigi(join(kat, 'ligi.toml'))['polska-1'].nazwa).toBe('Polska – Ekstraklasa');
  });

  it('składa indeks, plik meczu i świeżość', () => {
    const { kat, we, wy } = srodowisko();
    mkdirSync(wy, { recursive: true });
    const w = przygotuj({ wejscie: we, historia: join(kat, 'hist'), ligi: join(kat, 'ligi.toml'), wyjscie: wy, teraz: new Date('2026-12-01T12:00:00Z') });
    expect(w).toMatchObject({ mecze: 1, zrodlo: 'rynek' });

    const ind = JSON.parse(readFileSync(join(wy, 'indeks.json'), 'utf8'));
    expect(ind.dane_utc).toBe('2026-12-01T10:00:00Z');
    expect(ind.ligi['polska-1']).toBe('Polska – Ekstraklasa');
    expect(ind.mecze[0].kursy_1x2).toEqual([2.0, 3.5, 3.8]);
    const suma = ind.typy.filter((t) => t.rynek === 547).reduce((a, t) => a + t.pewnosc, 0);
    expect(suma).toBeCloseTo(1, 3);

    const m = JSON.parse(readFileSync(join(wy, 'mecz', '1.json'), 'utf8'));
    expect(m.forma.g.map((f) => f.wynik)).toEqual(['W', 'R', 'W']); // najnowsze pierwsze
    expect(m.forma.a.map((f) => f.wynik)).toEqual(['P', 'P', 'R']);
    expect(m.h2h).toHaveLength(2);
    const pow = m.typy.find((t) => t.rynek === 704 && t.wybor === 'pow');
    // Lech: 8+5=13 ✔, 4+6=10 ✔, 7+3=10 ✔ → 3/3; u siebie: 13, 10 → 2/2
    expect(pow.pokrycia.g).toEqual([3, 3]);
    expect(pow.pokrycia.g_dom).toEqual([2, 2]);
    expect(pow.pokrycia.h2h).toEqual([2, 2]);

    const sw = JSON.parse(readFileSync(join(wy, 'swiezosc.json'), 'utf8'));
    expect(sw.mecze[0]).toMatchObject({ id: '1', nazwa: 'Lech Poznań – Legia Warszawa', sklady: false });
  });
});
