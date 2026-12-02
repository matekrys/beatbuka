import { wczytajSwiezosc } from '../dane';
import { utworzAtrape } from './atrapa';
import { utworzHttp } from './http';
import { WERSJA_TESTOWA, zablokujZapisy } from './testowa';
import type { Bramka } from './typy';

// Bez VITE_BRAMKA_URL działa atrapa. Po wdrożeniu Etapu 6: zmienna repo BRAMKA_URL → build.
const adres = import.meta.env.VITE_BRAMKA_URL as string | undefined;
const bazowa: Bramka = adres
  ? utworzHttp(adres, import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
  : utworzAtrape(() => wczytajSwiezosc());
// Wersja testowa: odczyty działają, zapisy są blokowane w adapterze (bramka/testowa.ts).
export const bramka: Bramka = WERSJA_TESTOWA ? zablokujZapisy(bazowa) : bazowa;
export * from './typy';
