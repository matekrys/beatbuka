// Web Worker: składanie kuponów poza wątkiem interfejsu. Dane (kupony.json) wczytuje raz,
// próbki symulatora betbuildera trzyma między zapytaniami, więc kolejne przełączenia przedziału są szybkie.
import { Probki, wejscieModelu, zlozKupony, type Filtr, type KursyGrup, type WejscieK } from '../../../kupony/kupony.ts';

export type Zapytanie = { typ: 'dane'; we: WejscieK } | { typ: 'licz'; nr: number; filtr: Filtr; teraz: string; kursy?: KursyGrup; tylkoSprawdzone?: boolean };
export type Odpowiedz = { nr: number; wynik: ReturnType<typeof zlozKupony> } | { nr: number; blad: string };

let we: WejscieK | null = null;
let probki: Probki | null = null;
/** Widok Modelu pokryć (pewność i value z pól 10–11), liczony raz na plik danych. */
let wePokrycia: WejscieK | null = null;

self.onmessage = (e: MessageEvent<Zapytanie>) => {
  const z = e.data;
  if (z.typ === 'dane') {
    we = z.we;
    probki = new Probki(we);
    wePokrycia = null;
    return;
  }
  try {
    if (!we || !probki) throw new Error('Brak danych kuponów.');
    const weM = z.filtr.model === 'pokrycia' ? (wePokrycia ??= wejscieModelu(we, 'pokrycia')) : we;
    probki.kursy = z.kursy ?? new Map();
    const wynik = zlozKupony(we, z.filtr, new Date(z.teraz), { tylkoSprawdzone: !!z.tylkoSprawdzone }, probki, weM);
    (self as unknown as Worker).postMessage({ nr: z.nr, wynik } satisfies Odpowiedz);
  } catch (err) {
    (self as unknown as Worker).postMessage({ nr: z.nr, blad: (err as Error).message } satisfies Odpowiedz);
  }
};
