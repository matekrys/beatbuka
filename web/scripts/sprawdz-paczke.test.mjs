import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nazwaWTekscie, sprawdzKatalog } from './sprawdz-paczke.mjs';

describe('paczka strony bez nazwy bukmachera', () => {
  it('łapie nazwę w każdej odmianie i wielkości liter', () => {
    for (const x of ['Superbet', 'SUPERBETU', 'sprawdź w Superbecie', '"zrodlo_kursu":"superbet"', 'Superbets']) expect(nazwaWTekscie(x, 'a.js'), x).toHaveLength(1);
    expect(nazwaWTekscie('oferta bukmachera, Superliga, super')).toEqual([]);
  });
  it('dopuszcza tylko pole kodu `superbets` i tylko w plikach .js', () => {
    expect(nazwaWTekscie('f.superbets!=="bez",{superbets:e.rodzaj}', 'index.js')).toEqual([]);
    expect(nazwaWTekscie('{"superbets":1}', 'indeks.json')).toHaveLength(1);
    expect(nazwaWTekscie('tekst "superbets"', 'index.js')).toHaveLength(1);
  });
  it('przegląda podkatalogi', () => {
    const kat = mkdtempSync(join(tmpdir(), 'bb-paczka-'));
    mkdirSync(join(kat, 'dane', 'mecz'), { recursive: true });
    writeFileSync(join(kat, 'index.html'), 'BeatBuka');
    expect(sprawdzKatalog(kat)).toEqual([]);
    writeFileSync(join(kat, 'dane', 'mecz', '1.json'), '{"zrodlo_kursu":"superbet"}');
    expect(sprawdzKatalog(kat)).toMatchObject([{ plik: join('dane', 'mecz', '1.json'), ile: 1 }]);
  });
  it('kontrola jest częścią `npm run build`', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(scripts.build).toContain('sprawdz-paczke.mjs');
  });
});
