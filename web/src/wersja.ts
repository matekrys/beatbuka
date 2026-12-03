// Wersja buildu: index.html i dane z pamięci przeglądarki (GitHub Pages: Cache-Control max-age=600) mogą przez
// kilka minut po wdrożeniu wskazywać poprzednią wersję strony. Przy starcie strona porównuje swój identyfikator
// buildu z wersja.json pobranym bez pamięci podręcznej i w razie różnicy przeładowuje się raz. Gdy nowa wersja
// pojawi się w trakcie pracy, przy powrocie do karty pokazuje się pasek „Odśwież”.
import { signal } from '@preact/signals';

export const WERSJA_BUDOWY: string = __WERSJA_BUDOWY__;
export const nowaWersja = signal(false);

const KLUCZ = 'bb.przeladowanie';

async function wersjaNaSerwerze(): Promise<string | null> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}wersja.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = (await r.json()) as { wersja?: unknown };
    return typeof j.wersja === 'string' ? j.wersja : null;
  } catch {
    return null;
  }
}

/** Przy starcie: inna wersja na serwerze → jedno przeładowanie (bez pętli, gdy pośrednik nadal podaje starą stronę). */
export async function sprawdzWersjePrzyStarcie(): Promise<void> {
  const w = await wersjaNaSerwerze();
  if (!w || w === WERSJA_BUDOWY) return;
  let juz: string | null = null;
  try {
    juz = sessionStorage.getItem(KLUCZ);
    sessionStorage.setItem(KLUCZ, w);
  } catch {
    /* prywatne okno */
  }
  if (juz === w) nowaWersja.value = true;
  else location.reload();
}

let ostatnio = 0;
/** Po powrocie do karty (najczęściej co minutę): nowa wersja → pasek z przyciskiem „Odśwież”. */
export function sledzWersje(): void {
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || nowaWersja.value || Date.now() - ostatnio < 60_000) return;
    ostatnio = Date.now();
    const w = await wersjaNaSerwerze();
    if (w && w !== WERSJA_BUDOWY) nowaWersja.value = true;
  });
}
