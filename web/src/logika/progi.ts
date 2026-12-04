// Progi kolorów (decyzja autora 2026-12-02, kolory 2026-12-04), jednolite w całej aplikacji: pokrycia i pewność.
// Kolor nigdy nie jest jedynym nośnikiem informacji: liczba zostaje obok. Złoto tylko dla value i akcji.
export type Poziom = 'dobry' | 'sredni' | 'slaby';

/**
 * Pokrycia (trafienia / mecze): ≥ 80% zielony, 60–79% łagodny pomarańcz, < 60% szary (decyzja autora 2026-12-04).
 * 14/20 czy 7/10 to nie jest „złe” pokrycie, więc bez czerwieni i bez krzykliwego pomarańczu. Przygaszona zieleń
 * (#70B394, wersja testowa) zlewała się z pełną zielenią, stąd ciepły, przygaszony pomarańcz. Kolory (styl/tokeny.css), kontrast tekstu „x/y” wg WCAG na --color-bg / --color-surface / --color-surface2:
 *   - dobry:  --color-win #2FD67B (10,4 / 9,7 / 8,7 : 1),
 *   - sredni: --color-sredni #E8A867, łagodny pomarańcz (9,6 / 9,0 / 8,1 : 1); #F2B66D odrzucony: za blisko złota value,
 *   - slaby:  tekst --color-mute #9B9BA5 (7,2 / 6,7 / 6,0 : 1), pasek --color-draw #8A8A94.
 * Wszystkie spełniają AA (≥ 4,5:1). Złota (--color-accent) celowo nie używamy: jest zarezerwowane dla value i akcji.
 */
export const PROGI_POKRYC = { dobry: 0.8, sredni: 0.6 } as const;
/**
 * Pewność: ≥ 80% zielony, 70–79% łagodny pomarańcz, < 70% szary, w tych samych kolorach co pokrycia (decyzja autora
 * 2026-12-04, wcześniej 70–79% był ostrym pomarańczem #FF9F1C). Szary zamiast czerwonego, bo pewność 65% to nie jest „źle”
 * (np. kupony z wyższego przedziału), a czerwień sugerowałaby przegraną. Inne są tylko progi (70% zamiast 60%).
 */
export const PROGI_PEWNOSCI = { dobry: 0.8, sredni: 0.7 } as const;

export function poziomPokryc(traf: number, n: number): Poziom | null {
  if (!(n > 0)) return null;
  const u = traf / n;
  return u >= PROGI_POKRYC.dobry - 1e-9 ? 'dobry' : u >= PROGI_POKRYC.sredni - 1e-9 ? 'sredni' : 'slaby';
}
export function poziomPewnosci(p: number): Poziom {
  return p >= PROGI_PEWNOSCI.dobry - 1e-9 ? 'dobry' : p >= PROGI_PEWNOSCI.sredni - 1e-9 ? 'sredni' : 'slaby';
}
