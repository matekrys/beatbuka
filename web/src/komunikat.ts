import { signal } from '@preact/signals';

export const komunikat = signal<string | null>(null);
let t: ReturnType<typeof setTimeout> | undefined;
export function pokaz(tekst: string, ms = 4200): void {
  komunikat.value = tekst;
  clearTimeout(t);
  t = setTimeout(() => (komunikat.value = null), ms);
}
