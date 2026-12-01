// Pewność z kursu Superbetu bez marży: zapas, gdy model (Etap 3) nie opublikował typów.

/** Pewności bez marży dla grupy kursów jednego rynku. */
export function bezMarzy(kursy) {
  const odw = kursy.map((k) => 1 / k);
  const s = odw.reduce((a, b) => a + b, 0);
  return odw.map((x) => x / s);
}

/** Klucz grupy wzajemnie wykluczających się wyborów (rynek + linia). */
export function kluczGrupy(rynekId, rynek, wybor, linia) {
  if (rynek.typ === 'handicap_azj' && linia != null) return `${rynekId}|${wybor === '1' ? linia : -linia}`;
  return `${rynekId}|${linia ?? ''}`;
}

/** Ile wyborów musi mieć kompletna grupa, żeby zdjąć marżę. */
export function pelnaGrupa(rynek) {
  switch (rynek.typ) {
    case '1x2':
    case 'handicap_eur':
      return 3;
    case 'podwojna':
      return 3; // 1X, X2, 12 — suma pewności to 2, normujemy osobno
    case 'polowa_mecz':
      return 9;
    case 'ktora_polowa':
      return 3;
    case 'dokladny':
    case 'multi':
      return 0; // pełna lista nieznana; ocenimy po sumie
    default:
      return 2;
  }
}
