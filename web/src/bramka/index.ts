import { wczytajSwiezosc } from '../dane';
import { utworzAtrape } from './atrapa';
import { utworzHttp } from './http';
import type { Bramka } from './typy';

// Bez VITE_BRAMKA_URL działa atrapa. Po wdrożeniu Etapu 6: zmienna repo BRAMKA_URL → build.
const adres = import.meta.env.VITE_BRAMKA_URL as string | undefined;
export const bramka: Bramka = adres
  ? utworzHttp(adres, import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
  : utworzAtrape(() => wczytajSwiezosc());
export * from './typy';
