import type { Typ, RynekOpis } from '../typy';
import { nazwaZdarzenia, type Druzyny } from './format';

/** Etykieta z modelu, a gdy jej brak (zapas bez modelu), zbudowana lokalnie. */
export function etykieta(t: Pick<Typ, 'etykieta' | 'rynek' | 'wybor' | 'linia'>, rynki: Record<string, RynekOpis>, m: Druzyny): string {
  if (t.etykieta) return t.etykieta;
  const r = rynki[t.rynek];
  return r ? nazwaZdarzenia(r, t.wybor, t.linia, m) : `${t.wybor}${t.linia != null ? ` ${t.linia}` : ''}`;
}
export const nazwaLigi = (ligi: Record<string, { nazwa: string }>, k: string): string => ligi[k]?.nazwa ?? k;
