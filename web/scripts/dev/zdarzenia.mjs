// Ocena zdarzeń na historycznym meczu i pewność rynkowa (kurs bez marży).
// Mecz historyczny w perspektywie naszego meczu: każda statystyka to para [g, a],
// gdzie g = strona naszego gospodarza (dla meczów gościa odwracamy role wcześniej).

/** Para [g, a] dla statystyki i zakresu albo null, gdy brak danych. */
export function para(m, stat, zakres) {
  if (zakres === 'mecz') return m[stat] ?? null;
  if (zakres === '1p') return m[`${stat}_1p`] ?? null;
  if (zakres === '2p') {
    const c = m[stat];
    const p = m[`${stat}_1p`];
    if (!c || !p) return null;
    return [c[0] - p[0], c[1] - p[1]];
  }
  return null;
}

function wartosc(pr, podmiot) {
  return podmiot === 'g' ? pr[0] : podmiot === 'a' ? pr[1] : pr[0] + pr[1];
}

/** true = weszłoby, false = nie, null = brak danych albo zwrot (nie liczymy). */
export function trafia(rynek, wybor, linia, m) {
  const { stat, zakres, podmiot, typ } = rynek;
  const pr = para(m, stat, zakres);
  if (typ === 'ktora_polowa') {
    const c = m[stat];
    const p = m[`${stat}_1p`];
    if (!c || !p) return null;
    const p1 = wartosc(p, podmiot);
    const p2 = wartosc(c, podmiot) - p1;
    const w = p1 > p2 ? '1p' : p2 > p1 ? '2p' : 'X';
    return w === wybor;
  }
  if (typ === 'polowa_mecz') {
    const c = m[stat];
    const p = m[`${stat}_1p`];
    if (!c || !p) return null;
    const z = (x) => (x[0] > x[1] ? '1' : x[0] < x[1] ? '2' : 'X');
    return `${z(p)}/${z(c)}` === wybor;
  }
  if (!pr) return null;
  const [g, a] = pr;
  const roz = g - a;
  switch (typ) {
    case '1x2':
      return (roz > 0 ? '1' : roz < 0 ? '2' : 'X') === wybor;
    case 'podwojna':
      return wybor.includes(roz > 0 ? '1' : roz < 0 ? '2' : 'X');
    case 'dnb':
      if (roz === 0) return null;
      return (roz > 0 ? '1' : '2') === wybor;
    case 'ou': {
      if (linia == null) return null;
      const v = wartosc(pr, podmiot) - linia;
      if (Math.abs(v) < 1e-9 || Math.abs(Math.abs(v) - 0.25) < 1e-9) return null;
      return wybor === 'pow' ? v > 0 : v < 0;
    }
    case 'btts':
      return (g > 0 && a > 0) === (wybor === 'tak');
    case 'kazda_pow':
      return (g > linia && a > linia) === (wybor === 'tak');
    case 'parzyste':
      return (wartosc(pr, podmiot) % 2 === 0) === (wybor === 'parz');
    case 'multi': {
      const v = wartosc(pr, podmiot);
      if (wybor.endsWith('+')) return v >= Number(wybor.slice(0, -1));
      const [od, doo] = wybor.split('-').map(Number);
      return v >= od && v <= doo;
    }
    case 'dokladny':
      return `${g}:${a}` === wybor;
    case 'handicap_azj': {
      if (linia == null || Math.abs(linia * 2) % 1 !== 0) return null; // ćwiartki pomijamy
      const v = wybor === '1' ? roz + linia : -roz + linia;
      if (Math.abs(v) < 1e-9) return null;
      return v > 0;
    }
    case 'handicap_eur': {
      if (linia == null) return null;
      const v = roz + linia;
      return (v > 0 ? '1' : v < 0 ? '2' : 'X') === wybor;
    }
    default:
      return null;
  }
}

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
