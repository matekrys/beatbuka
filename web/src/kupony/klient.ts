// Klient Workera kuponów: jedno zapytanie naraz, starsze wyniki są odrzucane (szybkie klikanie filtrów).
import type { Filtr, WejscieK, WynikK } from '../../../kupony/kupony.ts';
import type { Odpowiedz, Zapytanie } from './worker';

let worker: Worker | null = null;
let daneWorkera: WejscieK | null = null;
let nr = 0;
const czekajace = new Map<number, { ok: (w: WynikK) => void; zle: (e: Error) => void }>();

function wezWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Odpowiedz>) => {
      const o = e.data;
      const c = czekajace.get(o.nr);
      if (!c) return;
      czekajace.delete(o.nr);
      if ('blad' in o) c.zle(new Error(o.blad));
      else c.ok(o.wynik);
    };
    worker.onerror = (e) => {
      for (const c of czekajace.values()) c.zle(new Error(e.message || 'Błąd obliczeń.'));
      czekajace.clear();
    };
  }
  return worker;
}

/** Złóż kupony. Odrzuca się z `null`, gdy w międzyczasie przyszło nowsze zapytanie. */
export function licz(we: WejscieK, filtr: Filtr, teraz: Date): Promise<WynikK | null> {
  const w = wezWorker();
  if (daneWorkera !== we) {
    w.postMessage({ typ: 'dane', we } satisfies Zapytanie);
    daneWorkera = we;
  }
  const moj = ++nr;
  for (const [n, c] of czekajace) if (n < moj) c.ok(null as never);
  for (const n of [...czekajace.keys()]) if (n < moj) czekajace.delete(n);
  return new Promise((ok, zle) => {
    czekajace.set(moj, { ok: (x) => ok(moj === nr ? x : null), zle });
    w.postMessage({ typ: 'licz', nr: moj, filtr, teraz: teraz.toISOString() } satisfies Zapytanie);
  });
}
