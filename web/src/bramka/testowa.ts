// Wersja testowa strony (/beatbuka/test/): zapisy do bramki są wyłączone w adapterze,
// nie tylko w przyciskach. Każda nowa metoda zapisu w interfejsie Bramka musi trafić do METODY_ZAPISU.
// Opis: docs/wersje-testowe.md.
import { T } from '../teksty';
import { BladBramki, type Bramka } from './typy';

export const WERSJA_TESTOWA = import.meta.env.VITE_WERSJA_TESTOWA === '1';
export const GALAZ_TESTOWA = (import.meta.env.VITE_GALAZ_TESTOWA as string | undefined) || null;
/** Na wersji głównej: nazwa istniejącej gałęzi testowej (link do /test/) albo null. */
export const ISTNIEJE_TEST = (import.meta.env.VITE_TEST_ISTNIEJE as string | undefined) || null;

export const METODY_ZAPISU = ['odswiez', 'zapiszKupon', 'poprawKupon', 'zmienKsywke'] as const;
/** Metody zapisu panelu administracji (bramka.admin). */
export const METODY_ZAPISU_ADMINA = ['zablokuj', 'rozliczZdarzenie', 'rozliczKupon'] as const;

export function zablokujZapisy(b: Bramka): Bramka {
  const blad = () => Promise.reject(new BladBramki(T.test.zapisWylaczony, 403));
  return {
    ...b,
    rodzaj: b.rodzaj,
    odswiez: async () => ({ uruchomiono: false, zuzytoLimit: false, komunikat: T.test.zapisWylaczony }),
    zapiszKupon: blad,
    poprawKupon: blad,
    zmienKsywke: blad,
    admin: { ...b.admin, zablokuj: blad, rozliczZdarzenie: blad, rozliczKupon: blad },
  };
}
