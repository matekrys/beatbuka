// Wybrany model pewności (wspólny przełącznik ekranów Typy, Mecz i Kupony): pewność i value typu według modelu.
import { MAKS_PEWNOSC_POKRYC, maHistorie } from '../../../kupony/kupony.ts';
import type { Typ } from '../typy';

export type Model = 'stat' | 'pokrycia';

export interface WidokModelu {
  pewnosc: number;
  /** Value bez podatku. */
  value: number;
  /** Value po podatku 12% (podpowiedź). */
  value12: number | null;
}

/**
 * Pewność i value typu w wybranym modelu; null, gdy model nie ma pewności dla tego zdarzenia.
 * Model pokryć, te same reguły co w kuponach: tylko zdarzenia z historią obu drużyn (co najmniej 5 z ostatnich 10
 * meczów każdej, inaczej okna 1/1 dają 100%), pewność przycięta do 99% (10/10 w oknach to nie 100%), value
 * przeliczone przy przycięciu.
 */
export function widokModelu(t: Pick<Typ, 'kurs' | 'pewnosc' | 'value' | 'value_12' | 'pokrycia' | 'pewnosc_pokrycia' | 'value_pokrycia' | 'value_12_pokrycia'>, model: Model): WidokModelu | null {
  if (model === 'pokrycia') {
    const surowa = t.pewnosc_pokrycia;
    if (surowa == null || !maHistorie(t.pokrycia)) return null;
    const p = Math.min(surowa, MAKS_PEWNOSC_POKRYC);
    const przycieta = p < surowa;
    return {
      pewnosc: p,
      value: !przycieta && t.value_pokrycia != null ? t.value_pokrycia : p * t.kurs - 1,
      value12: !przycieta && t.value_12_pokrycia != null ? t.value_12_pokrycia : p * t.kurs * 0.88 - 1,
    };
  }
  if (t.pewnosc == null) return null;
  return { pewnosc: t.pewnosc, value: t.value ?? t.pewnosc * t.kurs - 1, value12: t.value_12 ?? t.pewnosc * t.kurs * 0.88 - 1 };
}
