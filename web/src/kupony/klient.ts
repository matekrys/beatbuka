// Klient Workera kuponów: jedno zapytanie naraz, starsze wyniki są odrzucane (szybkie klikanie filtrów).
// Każde zapytanie kończy się wynikiem albo błędem: Worker, który się nie wczytał (np. stara wersja strony z pamięci
// przeglądarki wskazuje plik, którego już nie ma), przerwał pracę albo milczy dłużej niż CZAS_MAKS, jest zamykany,
// a następne zapytanie uruchamia go od nowa. Ekran nie zostaje w stanie wczytywania.
import type { Filtr, KursGrupy, KursyGrup, WejscieK, WynikK } from '../../../kupony/kupony.ts';
import { zlozSprawdzone, type GrupaBB } from '../../../kupony/sprawdzanie.ts';
import type { Odpowiedz, Zapytanie } from './worker';

/** Najdłuższy czas liczenia jednego zapytania (ms). Pomiar: najwolniejszy przypadek (Model pokryć, 100+) ok. 5 s. */
export const CZAS_MAKS = 60_000;

export const BLEDY = {
  start: 'Nie udało się uruchomić obliczeń kuponów. Odśwież stronę.',
  przerwane: 'Obliczenia kuponów zostały przerwane. Spróbuj ponownie.',
  czas: 'Obliczenia kuponów trwają zbyt długo. Spróbuj ponownie albo zawęź filtry.',
} as const;

type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'>;
let fabryka: () => WorkerLike = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let czasMaks = CZAS_MAKS;

/** Testy: podstawienie Workera i limitu czasu. */
export function ustawWorkerDoTestow(f: () => WorkerLike, czas = CZAS_MAKS): void {
  zamknij();
  fabryka = f;
  czasMaks = czas;
}

let worker: WorkerLike | null = null;
let daneWorkera: WejscieK | null = null;
let nr = 0;
const czekajace = new Map<number, { ok: (w: WynikK | null) => void; zle: (e: Error) => void; zegar: ReturnType<typeof setTimeout> }>();

function zamknij(blad?: string): void {
  worker?.terminate();
  worker = null;
  daneWorkera = null;
  for (const c of czekajace.values()) {
    clearTimeout(c.zegar);
    if (blad) c.zle(new Error(blad));
    else c.ok(null);
  }
  czekajace.clear();
}

function wezWorker(): WorkerLike {
  if (worker) return worker;
  let w: WorkerLike;
  try {
    w = fabryka();
  } catch {
    throw new Error(BLEDY.start);
  }
  let odpowiedzial = false;
  w.onmessage = (e: MessageEvent<Odpowiedz>) => {
    odpowiedzial = true;
    const o = e.data;
    const c = czekajace.get(o.nr);
    if (!c) return;
    clearTimeout(c.zegar);
    czekajace.delete(o.nr);
    if ('blad' in o) c.zle(new Error(o.blad));
    else c.ok(o.wynik);
  };
  // błąd wczytania pliku Workera (brak pliku, zły typ) przychodzi tu bez treści; błąd w trakcie liczenia z treścią
  w.onerror = (e) => {
    e.preventDefault?.();
    zamknij(odpowiedzial && e.message ? BLEDY.przerwane : BLEDY.start);
  };
  w.onmessageerror = () => zamknij(BLEDY.przerwane);
  worker = w;
  return w;
}

/** Złóż kupony. Rozwiązuje się `null`, gdy w międzyczasie przyszło nowsze zapytanie. */
export function licz(we: WejscieK, filtr: Filtr, teraz: Date, kursy?: KursyGrup, tylkoSprawdzone = false): Promise<WynikK | null> {
  let w: WorkerLike;
  try {
    w = wezWorker();
  } catch (e) {
    return Promise.reject(e);
  }
  if (daneWorkera !== we) {
    w.postMessage({ typ: 'dane', we } satisfies Zapytanie);
    daneWorkera = we;
  }
  const moj = ++nr;
  for (const [n, c] of czekajace) {
    if (n >= moj) continue;
    clearTimeout(c.zegar);
    c.ok(null);
    czekajace.delete(n);
  }
  return new Promise((ok, zle) => {
    const zegar = setTimeout(() => {
      if (!czekajace.has(moj)) return;
      zamknij(BLEDY.czas);
    }, czasMaks);
    czekajace.set(moj, { ok: (x) => ok(moj === nr ? x : null), zle, zegar });
    w.postMessage({ typ: 'licz', nr: moj, filtr, teraz: teraz.toISOString(), ...(kursy?.size ? { kursy } : {}), ...(tylkoSprawdzone ? { tylkoSprawdzone } : {}) } satisfies Zapytanie);
  });
}

/** Po tylu ms od kliknięcia nie zaczynamy kolejnego sprawdzania: kupony pokazują się z tym, co już wiadomo. */
export const CZAS_SPRAWDZANIA = 12_000;
let seria = 0;

/**
 * Kupony ze sprawdzonym łącznym kursem BetBuildera (pętla: kupony/sprawdzanie.ts). Nowsze wywołanie unieważnia starsze
 * także między rundami: starsze nie wysyła już nic do Workera, więc nie anuluje nowego zapytania.
 */
export function liczSprawdzone(
  we: WejscieK,
  filtr: Filtr,
  teraz: Date,
  zrodlo: { znane: () => Map<string, KursGrupy>; sprawdz: (g: GrupaBB[]) => Promise<KursyGrup> },
  czas = CZAS_SPRAWDZANIA,
): Promise<WynikK | null> {
  const moja = ++seria;
  const koniec = Date.now() + czas;
  return zlozSprawdzone({
    kursy: zrodlo.znane(),
    licz: (kursy, tylko) => (moja === seria ? licz(we, filtr, teraz, kursy, tylko) : Promise.resolve(null)),
    sprawdz: async (g) => (moja === seria && Date.now() < koniec ? zrodlo.sprawdz(g) : new Map()),
  }).then((w) => (moja === seria ? w : null));
}
