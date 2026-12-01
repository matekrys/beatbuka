import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { danePodgladu, wczytajLigi } from './dane-podgladu.mjs';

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
    expect(wczytajLigi(join(kat, 'ligi.toml'))['polska-1']).toEqual({ nazwa: 'Polska – Ekstraklasa', statystyki: true });
  });

  it('składa typy.json i mecze/<id>.json w formacie kontraktu', () => {
    const { kat, we, wy } = srodowisko();
    mkdirSync(wy, { recursive: true });
    expect(danePodgladu({ wejscie: we, historia: join(kat, 'hist'), ligi: join(kat, 'ligi.toml'), wyjscie: wy })).toBe(1);
    const t = JSON.parse(readFileSync(join(wy, 'typy.json'), 'utf8'));
    const pow = t.mecze[0].typy.find((x) => x[0] === 704 && x[1] === 'pow');
    // Lech: 13 ✔, 10 ✔, 10 ✔ → g10 3/3; u siebie 2/2; H2H 2/2
    expect(pow[13].slice(2, 6)).toEqual([3, 3, 2, 2]);
    expect(pow[13].slice(12, 14)).toEqual([2, 2]);
    const m = JSON.parse(readFileSync(join(wy, 'mecze', '1.json'), 'utf8'));
    expect(m.forma.g.map((f) => f.wynik)).toEqual(['W', 'R', 'W']);
    expect(m.forma.a.map((f) => f.wynik)).toEqual(['P', 'P', 'R']);
    expect(m.h2h).toHaveLength(2);
    expect(m.statystyki.rozne.g.za).toBeCloseTo((8 + 6 + 7) / 3, 1);
  });
});
