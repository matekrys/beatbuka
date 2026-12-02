// Sekwencja trafień zdarzenia w ostatnich meczach drużyn (grafika pokryć): z formy i H2H z pliku meczu,
// rozliczana tą samą funkcją co model (symulator/symulator.ts ↔ beatbuka/rozliczenie.py), z perspektywy drużyny
// jak w beatbuka/model/pokrycia.py. Wynik sprawdzamy z licznikami pokryć Etapu 3: gdy się nie zgadza
// (forma ma tylko 10 meczów, część bez statystyk), wracamy do samych liczników (bez kolejności).
import { rozlicz, type Statystyki, type Zdarzenie } from '../../../symulator/symulator.ts';
import type { MeczH2H, RynekOpis, Szczegoly, Typ, WierszFormy } from '../typy';

export interface Kratka {
  traf: boolean;
  /** Mecz w tej samej roli co dziś (gospodarz u siebie, gość na wyjeździe). */
  rola?: boolean;
  opis?: string;
}
export interface Sekwencje {
  g: Kratka[] | null;
  a: Kratka[] | null;
  h2h: Kratka[] | null;
}

// klucz formy → kolumna statystyk rozliczenia (bez sufiksu _g/_a)
const KOL: Record<string, [string, string]> = {
  gole: ['gole', ''], gole_1p: ['gole', '_1p'], rozne: ['rozne', ''], kartki: ['kartki_sb', ''], strzaly: ['strzaly', ''],
  celne: ['celne', ''], faule: ['faule', ''], spalone: ['spalone', ''], obrony: ['obrony', ''],
};

/** Para [g, a] z wiersza → słownik statystyk w formacie wierszy historii. */
function statystyki(w: Record<string, unknown>, odwroc: boolean): Statystyki {
  const st: Statystyki = {};
  for (const [klucz, [kol, suf]] of Object.entries(KOL)) {
    const p = w[klucz];
    if (!Array.isArray(p) || p.length < 2 || p[0] == null || p[1] == null) continue;
    const [x, y] = odwroc ? [p[1], p[0]] : [p[0], p[1]];
    st[`${kol}_g${suf}`] = Number(x);
    st[`${kol}_a${suf}`] = Number(y);
  }
  return st;
}

function zbierz(z: Zdarzenie, wiersze: { st: Statystyki; rola?: boolean; opis?: string }[], ile: number): Kratka[] {
  const out: Kratka[] = [];
  for (const w of wiersze) {
    const r = rozlicz(z, w.st);
    if (r === 'W' || r === 'PW') out.push({ traf: true, rola: w.rola, opis: w.opis });
    else if (r === 'P' || r === 'PP') out.push({ traf: false, rola: w.rola, opis: w.opis });
    if (out.length >= ile) break;
  }
  return out.reverse(); // od najstarszego do najnowszego (od lewej)
}

const dataKr = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const wynikTekst = (w: WierszFormy) => (w.gole ? `${w.gole[0]}:${w.gole[1]}` : '');

function zgodne(k: Kratka[], p: number[] | null, i: number): Kratka[] | null {
  if (!p) return k.length ? k : null;
  return k.length === p[i + 1] && k.filter((x) => x.traf).length === p[i] ? k : null;
}

export function zdarzenieTypu(rynki: Record<string, RynekOpis>, t: Pick<Typ, 'rynek' | 'wybor' | 'linia'>): Zdarzenie | null {
  const r = rynki[String(t.rynek)] as (RynekOpis & { stat?: string; zakres?: string; podmiot?: string; typ?: string }) | undefined;
  if (!r?.stat || !r.zakres || !r.podmiot || !r.typ) return null;
  return { statystyka: r.stat, zakres: r.zakres as Zdarzenie['zakres'], podmiot: r.podmiot as Zdarzenie['podmiot'], typ: r.typ, wybor: t.wybor, linia: t.linia };
}

/** Sekwencje trafień: gospodarz (ostatnie 10), gość (ostatnie 10), H2H (do 5). null = brak danych do grafiki. */
export function sekwencje(z: Zdarzenie | null, sz: Szczegoly | null, pokrycia: number[] | null): Sekwencje | null {
  if (!z || !sz?.forma) return null;
  const g = zbierz(
    z,
    sz.forma.g.map((w) => ({ st: statystyki(w, false), rola: w.dom, opis: `${dataKr(w.data)} · ${w.dom ? 'dom' : 'wyj.'} · ${w.rywal} ${wynikTekst(w)}` })),
    10,
  );
  const a = zbierz(
    z,
    sz.forma.a.map((w) => ({ st: statystyki(w, true), rola: !w.dom, opis: `${dataKr(w.data)} · ${w.dom ? 'dom' : 'wyj.'} · ${w.rywal} ${wynikTekst(w)}` })),
    10,
  );
  const gosp = sz.historia?.g;
  const h = zbierz(
    z,
    (sz.h2h ?? []).map((w: MeczH2H) => ({ st: statystyki(w, gosp != null && w.gospodarz !== gosp), opis: `${dataKr(w.data)} · ${w.gospodarz} – ${w.gosc} ${w.gole ? `${w.gole[0]}:${w.gole[1]}` : ''}` })),
    5,
  );
  return { g: zgodne(g, pokrycia, 2), a: zgodne(a, pokrycia, 8), h2h: zgodne(h, pokrycia, 12) };
}
