// Minimalny kurs zdarzenia: wspólne zasady pola „Min. kurs” na ekranach Typy i Kupony (każdy ekran ma własną wartość).

export const MIN_KURS_OD = 1.01;
export const MIN_KURS_DO = 5;
export const minKursPoprawny = (k: number | null | undefined): k is number =>
  typeof k === 'number' && Number.isFinite(k) && k >= MIN_KURS_OD - 1e-9 && k <= MIN_KURS_DO + 1e-9;
/** Domyślny minimalny kurs zdarzenia (jak MIN_KURS_ZDARZENIA w kupony/kupony.ts): 1,15 od 2026-12-11 (wcześniej 1,20, a jeszcze wcześniej 1,10). */
export const MIN_KURS_DOMYSLNY = 1.15;
/** Dawne domyślne min. kursu: zapisane w przeglądarce przez starszą stronę = nikt ich nie ustawiał ręcznie. */
export const STARE_DOMYSLNE_MIN_KURSU = [1.1, 1.2];
