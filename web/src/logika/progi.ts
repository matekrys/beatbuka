// Progi kolorów (decyzja autora 2026-12-02, kolory 2026-12-04), jednolite w całej aplikacji: pokrycia i pewność.
// Kolor nigdy nie jest jedynym nośnikiem informacji: liczba zostaje obok. Złoto tylko dla value i akcji.
export type Poziom = 'dobry' | 'sredni' | 'slaby';

/**
 * Wyróżniamy tylko dobre wartości (decyzja autora 2026-12-04, karta kuponu): kolor dostaje wyłącznie poziom „dobry”,
 * średni to zwykły tekst, słaby jest przygaszony. Pomarańcz (--color-sredni) usunięty: odstraszał i krzyczał.
 * Pokrycia (trafienia / mecze): ≥ 80% zielony, 60–79% zwykły tekst, < 60% szary. Kolory (styl/tokeny.css), kontrast
 * tekstu wg WCAG na --color-bg / --color-surface / --color-surface2:
 *   - dobry:  --color-win #2FD67B (10,4 / 9,7 / 8,7 : 1), pasek w tym samym kolorze,
 *   - sredni: tekst --color-ink #F5F5F6 (18,2 / 16,9 / 15,2 : 1), pasek neutralny jasnoszary --color-neutralny #C9C9D1,
 *   - slaby:  tekst --color-mute #9B9BA5 (7,2 / 6,7 / 6,0 : 1), pasek --color-draw #8A8A94.
 * Złota (--color-accent) celowo nie używamy: jest zarezerwowane dla value i akcji.
 */
export const PROGI_POKRYC = { dobry: 0.8, sredni: 0.6 } as const;
/**
 * Pewność: ≥ 80% zielony, 70–79% zwykły tekst, < 70% szary, w tych samych kolorach co pokrycia (2026-12-04).
 * Szary zamiast czerwonego, bo pewność 65% to nie jest „źle”. Inne są tylko progi (70% zamiast 60%).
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
