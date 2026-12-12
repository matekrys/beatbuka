// Pilnuje, żeby kopia tokenów w stronie (tokeny.css) była zgodna ze źródłem prawdy design systemu
// (design/beatbuka/tokens/tokens.css) i żeby w stylach strony nie pojawiały się kolory spoza tokenów.
// (plik .mjs w scripts/, bo testy w src/ nie mają typów Node, a Vitest nie czyta CSS przez ?raw)
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const plik = (sciezka) => readFileSync(new URL(sciezka, import.meta.url), 'utf8');
const ZRODLO = plik('../../design/beatbuka/tokens/tokens.css');
const STRONA = plik('../src/styl/tokeny.css');
const APP = plik('../src/styl/app.css');
/** Pozostałe style strony (bb.css: komponenty DS, szkielet.css: układ), poza kopią tokenów. */
const STYLE = readdirSync(new URL('../src/styl/', import.meta.url)).filter((f) => f.endsWith('.css') && f !== 'tokeny.css' && f !== 'app.css');

/** Bloki { … } po selektorze (w @media: warunek + selektor), zmienne jako mapa nazwa → wartość. */
function bloki(css) {
  const wynik = new Map();
  const plaski = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@import[^;]*;/g, '')
    .replace(/(@media[^{]+)\{((?:[^{}]*\{[^{}]*\})*\s*)\}/g, (_, warunek, srodek) => srodek.replace(/([^{}]+)\{([^{}]*)\}/g, (_x, sel, tresc) => `${warunek.trim()} ${sel.trim()} {${tresc}}\n`));
  for (const m of plaski.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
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

  it('blok telefonu jest w obu plikach i nie zmniejsza pola dotyku', () => {
    const tel = [...strona.keys()].filter((k) => k.startsWith('@media'));
    expect(tel).toHaveLength(1);
    expect(zrodlo.get(tel[0])?.size).toBeGreaterThan(10);
    expect(strona.get(tel[0]).has('--tap-min')).toBe(false);
    expect(strona.get(':root').get('--tap-min')).toBe('44px');
  });

  it('żaden rozmiar tekstu nie jest mniejszy niż 11 px', () => {
    for (const [, zm] of strona) for (const [n, v] of zm) if (n.startsWith('--text-')) expect(parseFloat(v), n).toBeGreaterThanOrEqual(11);
    for (const f of ['app.css', ...STYLE]) {
      const css = plik(`../src/styl/${f}`);
      const px = [...css.matchAll(/(?:font-size: |font: \d+ )([\d.]+)px/g)].map((m) => Number(m[1]));
      expect(px.filter((x) => x < 11), f).toEqual([]);
    }
  });

  for (const f of STYLE) {
    it(`${f} nie ma kolorów wpisanych na sztywno`, () => {
      const css = plik(`../src/styl/${f}`).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) ?? []).toEqual([]);
    });
  }

  it('komponenty bb-* w stronie mają wszystkie klasy wzorca design systemu', () => {
    const klasy = (css) => new Set(css.replace(/\/\*[\s\S]*?\*\//g, '').match(/\.bb-[\w-]+/g) ?? []);
    const wzorzec = klasy(plik('../../design/beatbuka/css/beatbuka-components.css'));
    const strona = klasy(plik('../src/styl/bb.css'));
    const brak = [...wzorzec].filter((k) => !strona.has(k) && k !== '.bb-stage' && k !== '.bb-col');
    expect(brak).toEqual([]);
  });

  it('app.css nie ma kolorów wpisanych na sztywno (poza przyciskiem Google)', () => {
    const bezGoogle = APP.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\.google[^{]*\{[^}]*\}/g, '');
    expect(bezGoogle.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) ?? []).toEqual([]);
  });
});
