// Progi kolorów (decyzja autora 2026-12-02, kolory 2026-12-04), jednolite w całej aplikacji: pokrycia i pewność.
// Kolor nigdy nie jest jedynym nośnikiem informacji: liczba zostaje obok. Limonka (--brand) tylko dla value i akcji.
export type Poziom = 'dobry' | 'sredni' | 'slaby';

/**
 * Wyróżniamy tylko dobre wartości (decyzja autora 2026-12-04, karta kuponu): kolor dostaje wyłącznie poziom „dobry”,
 * średni to zwykły tekst, słaby jest przygaszony. Pomarańcz (--color-sredni) usunięty: odstraszał i krzyczał.
 * Pokrycia (trafienia / mecze): ≥ 80% zielony, 60–79% zwykły tekst, < 60% szary. Kolory z design systemu BeatBuka
 * (styl/tokeny.css), kontrast tekstu wg WCAG na --bg / --surface-1 / --surface-2:
 *   - dobry:  --color-win = --hit #2BD99A (10,6 / 9,8 / 8,9 : 1), pasek w tym samym kolorze,
 *   - sredni: tekst --color-ink = --ink #F2F4F8 (17,7 / 16,3 / 14,8 : 1), pasek --color-neutralny = --ink-muted #9AA3B2,
 *   - slaby:  tekst --color-mute = --ink-muted #9AA3B2 (7,6 / 7,1 / 6,4 : 1), pasek --color-draw = --ink-faint #6B7485.
 * Progi 80/60 to decyzja autora i mają pierwszeństwo przed przykładowymi progami z design systemu (70/40, bursztyn).
 * Limonki (--color-accent = --brand) celowo nie używamy: jest zarezerwowana dla value i akcji.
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
