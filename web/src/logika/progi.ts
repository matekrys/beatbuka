// Progi kolorów pokryć i pewności, jednolite w całej aplikacji (decyzja autora 2026-12-11, design system BeatBuka):
//   ≥ 80%  → poziom „dobry”  → --hit  (mięta),
//   60–79% → poziom „sredni” → --mid  (bursztyn),
//   < 60%  → poziom „slaby”  → --miss (koral).
// Te same progi dla pokryć (trafienia / mecze) i pewności. Mają pierwszeństwo przed przykładowymi progami z wzorców DS (70/40).
// Kolor nigdy nie jest jedynym nośnikiem informacji: liczba („8/10”, „86%”) zawsze zostaje obok.
// Limonka (--brand) nie oznacza progu: jest zarezerwowana dla akcji, zaznaczenia i value.
export type Poziom = 'dobry' | 'sredni' | 'slaby';

export const PROGI_POKRYC = { dobry: 0.8, sredni: 0.6 } as const;
export const PROGI_PEWNOSCI = { dobry: 0.8, sredni: 0.6 } as const;

/** Klasa progu z komponentów design systemu (bb-pct, bb-meter): t-hi / t-mid / t-lo. */
export const KLASA_DS: Record<Poziom, 't-hi' | 't-mid' | 't-lo'> = { dobry: 't-hi', sredni: 't-mid', slaby: 't-lo' };

export function poziomUdzialu(u: number, progi: { dobry: number; sredni: number } = PROGI_POKRYC): Poziom {
  return u >= progi.dobry - 1e-9 ? 'dobry' : u >= progi.sredni - 1e-9 ? 'sredni' : 'slaby';
}
export function poziomPokryc(traf: number, n: number): Poziom | null {
  if (!(n > 0)) return null;
  return poziomUdzialu(traf / n, PROGI_POKRYC);
}
export function poziomPewnosci(p: number): Poziom {
  return poziomUdzialu(p, PROGI_PEWNOSCI);
}
