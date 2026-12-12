// Kolumny rankingu Pokryć: jedna definicja dla nagłówków tabeli (od 1024 px) i pola „Sortuj” nad kartami (węższe ekrany).
import { T } from '../teksty';
import { kierunekPoczatkowy, type Filtry, type Sort } from './filtry';

const KK = T.typy.kolumny;
export interface Kolumna { id: Sort | null; nazwa: string; klasa?: string; opis?: string }
export const KOLUMNY: Kolumna[] = [
  { id: 'start', nazwa: KK.mecz },
  { id: 'zdarzenie', nazwa: KK.zdarzenie },
  ...T.pokrycia.okna.map((o): Kolumna => ({ id: o.id as Sort, nazwa: o.nazwa, klasa: 'kol-pp', opis: o.opis })),
  { id: 'pewnosc', nazwa: KK.pewnosc, klasa: 'kol-pew' },
  { id: 'kurs', nazwa: KK.kurs, klasa: 'prawo kol-kurs' },
  { id: 'value', nazwa: KK.value, klasa: 'prawo kol-value' },
  { id: null, nazwa: T.kupon.tytul, klasa: 'kol-kupon' },
];

/** Na liście „Sortuj” najpierw liczby, po których sortuje się najczęściej; mecz i zdarzenie na końcu. */
const waga = (s: Sort): number => (s === 'pewnosc' ? 0 : s === 'value' ? 1 : s === 'kurs' ? 2 : s === 'start' ? 4 : s === 'zdarzenie' ? 5 : 3);
/** Opcje pola „Sortuj”: wszystkie sortowalne kolumny tabeli, z pełnymi nazwami. */
export const OPCJE_SORTOWANIA: { id: Sort; nazwa: string }[] = KOLUMNY.flatMap((k) => (k.id ? [{ id: k.id, nazwa: T.typy.sortowanie[k.id] }] : [])).sort((a, b) => waga(a.id) - waga(b.id));

/** Wybór kolumny: ta sama odwraca kierunek, inna zaczyna od swojego kierunku początkowego. */
export const poSortowaniu = (f: Filtry, id: Sort): Filtry =>
  f.sort === id ? { ...f, kierunek: f.kierunek === 'rosnaco' ? 'malejaco' : 'rosnaco' } : { ...f, sort: id, kierunek: kierunekPoczatkowy(id) };
