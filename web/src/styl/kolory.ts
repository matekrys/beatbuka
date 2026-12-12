// Kolory z tokenów design systemu (tokeny.css) dla miejsc, które nie rozumieją var(--…):
// canvas uPlot (wykresy). W stylach inline i CSS używaj po prostu 'var(--brand)' itd.
// Nie wpisuj tu kolorów na sztywno: zapasowe wartości to kopia ciemnego motywu z design/beatbuka/tokens/tokens.css.
const ZAPAS: Record<string, string> = {
  '--bg': '#0B0D11',
  '--ink': '#F2F4F8',
  '--ink-muted': '#9AA3B2',
  '--line': '#2A303B',
  '--color-series': '#C6F432',
};

/** Wartość tokenu CSS z :root (w testach bez DOM: kopia z ZAPAS). */
export function token(nazwa: keyof typeof ZAPAS | string): string {
  if (typeof document !== 'undefined') {
    const v = getComputedStyle(document.documentElement).getPropertyValue(nazwa).trim();
    if (v && !v.startsWith('var(')) return v;
    if (v) return token(v.slice(4, -1).trim());
  }
  return ZAPAS[nazwa] ?? '#000000';
}

/** Kolor tokenu z przezroczystością (0–1), np. zAlfa('--color-series', .6). */
export function zAlfa(nazwa: string, alfa: number): string {
  const hex = token(nazwa).replace('#', '');
  const h = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}
