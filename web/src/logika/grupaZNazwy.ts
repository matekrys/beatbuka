/** Grupa rynku z nazwy zdarzenia (atrapa historii nie ma pełnych rynków). */
export function grupaZNazwy(n: string): string {
  const s = n.toLowerCase();
  if (s.includes('rożne')) return 'Rożne';
  if (s.includes('kartki')) return 'Kartki';
  if (s.includes('strzał')) return 'Strzały';
  if (s.includes('gol') || s.includes('obie strzelą')) return 'Gole';
  return 'Wynik';
}
