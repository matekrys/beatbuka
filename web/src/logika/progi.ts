// Progi kolorów (decyzja autora 2026-12-02), jednolite w całej aplikacji: pokrycia i pewność.
// Kolor nigdy nie jest jedynym nośnikiem informacji: liczba zostaje obok. Złoto tylko dla value i akcji.
export type Poziom = 'dobry' | 'sredni' | 'slaby';

/** Pokrycia (trafienia / mecze): ≥ 80% zielony, 60–79% pomarańczowy, < 60% czerwony. */
export const PROGI_POKRYC = { dobry: 0.8, sredni: 0.6 } as const;
/**
 * Pewność: ≥ 80% zielony, 70–79% pomarańczowy, < 70% szary. Szary zamiast czerwonego, bo pewność 65% to nie jest
 * „źle” (np. kupony z wyższego przedziału), a czerwień sugerowałaby przegraną; czerwony zostaje dla słabych pokryć.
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
