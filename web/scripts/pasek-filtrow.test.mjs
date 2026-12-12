import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('pasek filtrów zwinięty na każdej szerokości', () => {
  it('panel chowa reguła bez media query, a przycisku „Filtry” nic nie chowa', () => {
    const css = readFileSync(new URL('../src/styl/szkielet.css', import.meta.url), 'utf8');
    expect(css).toMatch(/^\.pasek-filtrow \.filtry:not\(\.rozwiniete\) \{ display: none; \}/m);
    expect(css).not.toMatch(/\.pasek-filtrow__przycisk \{[^}]*display: none/);
  });
});
