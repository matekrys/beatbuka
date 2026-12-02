// Web Worker: składanie kuponów poza wątkiem interfejsu. Dane (kupony.json) wczytuje raz,
// próbki symulatora betbuildera trzyma między zapytaniami, więc kolejne przełączenia przedziału są szybkie.
import { Probki, zlozKupony, type Filtr, type WejscieK } from '../../../kupony/kupony.ts';

export type Zapytanie = { typ: 'dane'; we: WejscieK } | { typ: 'licz'; nr: number; filtr: Filtr; teraz: string };
export type Odpowiedz = { nr: number; wynik: ReturnType<typeof zlozKupony> } | { nr: number; blad: string };

let we: WejscieK | null = null;
let probki: Probki | null = null;

self.onmessage = (e: MessageEvent<Zapytanie>) => {
  const z = e.data;
  if (z.typ === 'dane') {
    we = z.we;
    probki = new Probki(we);
    return;
  }
  try {
    if (!we || !probki) throw new Error('Brak danych kuponów.');
    const wynik = zlozKupony(we, z.filtr, new Date(z.teraz), {}, probki);
    (self as unknown as Worker).postMessage({ nr: z.nr, wynik } satisfies Odpowiedz);
  } catch (err) {
    (self as unknown as Worker).postMessage({ nr: z.nr, blad: (err as Error).message } satisfies Odpowiedz);
  }
};
