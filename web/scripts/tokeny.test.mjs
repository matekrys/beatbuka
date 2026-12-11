// Pilnuje, żeby kopia tokenów w stronie (tokeny.css) była zgodna ze źródłem prawdy design systemu
// (design/beatbuka/tokens/tokens.css) i żeby w stylach strony nie pojawiały się kolory spoza tokenów.
// (plik .mjs w scripts/, bo testy w src/ nie mają typów Node, a Vitest nie czyta CSS przez ?raw)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const plik = (sciezka) => readFileSync(new URL(sciezka, import.meta.url), 'utf8');
const ZRODLO = plik('../../design/beatbuka/tokens/tokens.css');
const STRONA = plik('../src/styl/tokeny.css');
const APP = plik('../src/styl/app.css');

/** Bloki { … } po selektorze, zmienne jako mapa nazwa → wartość. */
function bloki(css) {
  const wynik = new Map();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]*;/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    const zm = wynik.get(sel) ?? new Map();
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) zm.set(d[1], d[2].trim());
    wynik.set(sel, zm);
  }
  return wynik;
}

describe('tokeny design systemu', () => {
  const zrodlo = bloki(ZRODLO);
  const strona = bloki(STRONA);

  for (const [sel, zm] of zrodlo) {
    if (!zm.size) continue;
    it(`${sel}: każdy token ze źródła ma tę samą wartość w tokeny.css`, () => {
      const kopia = strona.get(sel);
      expect(kopia, `brak bloku ${sel} w tokeny.css`).toBeDefined();
      for (const [nazwa, wartosc] of zm) {
        const v = kopia.get(nazwa);
        // fonty: strona dokleja z przodu nazwę fontu z @fontsource ('Archivo Variable', 'Inter Variable')
        if (nazwa.startsWith('--font-')) expect(v?.endsWith(wartosc), `${nazwa}: ${v}`).toBe(true);
        else expect(v, nazwa).toBe(wartosc);
      }
    });
  }

  it('app.css nie ma kolorów wpisanych na sztywno (poza przyciskiem Google)', () => {
    const bezGoogle = APP.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\.google[^{]*\{[^}]*\}/g, '');
    expect(bezGoogle.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) ?? []).toEqual([]);
  });
});
