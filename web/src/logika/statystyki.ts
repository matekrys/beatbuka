// Statystyki historii kuponów. Prawdziwe liczy bramka (Etap 6, te same reguły);
// tu służą atrapie i testom: wypłata = stawka × (1 − podatek) × kurs, zwrot = stawka.
import type { FiltrZagrane, KuponZapisany, Statystyki, TrybPodatku } from '../bramka/typy';
import { dzienPL } from './format';
import { grupaZNazwy } from './grupaZNazwy';

export function wyplata(k: KuponZapisany, tryb: TrybPodatku): number | null {
  if (k.status === 'otwarty' || k.status === 'reczny') return null;
  if (k.status === 'zwrot') return k.stawka;
  if (k.status === 'przegrany') return 0;
  const pod = tryb === 'jak' ? k.podatek : tryb === '12' ? 0.12 : 0;
  return k.stawka * (1 - pod) * k.kurs;
}

export function policzStatystyki(wszystkie: KuponZapisany[], tryb: TrybPodatku, filtr: FiltrZagrane): Statystyki {
  const lista = wszystkie.filter((k) => (filtr === 'wszystkie' ? true : filtr === 'zagrane' ? k.zagrany : !k.zagrany));
  const rozl = lista
    .map((k) => ({ k, w: wyplata(k, tryb) }))
    .filter((x): x is { k: KuponZapisany; w: number } => x.w != null)
    .sort((a, b) => a.k.utworzono.localeCompare(b.k.utworzono));

  const stawki = rozl.reduce((a, x) => a + x.k.stawka, 0);
  const bilans = rozl.reduce((a, x) => a + x.w - x.k.stawka, 0);

  let wyg = 0, prz = 0, maxW = 0, maxP = 0;
  for (const { k } of rozl) {
    if (k.status === 'wygrany') { wyg++; prz = 0; } else if (k.status === 'przegrany') { prz++; wyg = 0; }
    maxW = Math.max(maxW, wyg);
    maxP = Math.max(maxP, prz);
  }

  const poDniu = new Map<string, number>();
  let narast = 0;
  for (const x of rozl) {
    narast += x.w - x.k.stawka;
    poDniu.set(dzienPL(x.k.utworzono), narast);
  }

  const przedzialy = [...new Set(rozl.map((x) => x.k.przedzial))].map((nazwa) => {
    const g = rozl.filter((x) => x.k.przedzial === nazwa);
    const st = g.reduce((a, x) => a + x.k.stawka, 0);
    const b = g.reduce((a, x) => a + x.w - x.k.stawka, 0);
    return { nazwa, kupony: g.length, skutecznosc: g.filter((x) => x.k.status === 'wygrany').length / g.length, bilans: b, roi: st ? b / st : 0 };
  });

  const zd = rozl.flatMap((x) => x.k.zdarzenia).filter((z) => z.status === 'wygrany' || z.status === 'przegrany');
  const rynkiMapa = new Map<string, { n: number; t: number }>();
  for (const z of zd) {
    const g = grupaZNazwy(z.nazwa);
    const v = rynkiMapa.get(g) ?? { n: 0, t: 0 };
    v.n++;
    if (z.status === 'wygrany') v.t++;
    rynkiMapa.set(g, v);
  }
  const kub = new Map<number, { n: number; t: number }>();
  for (const z of zd) {
    const b = Math.min(0.95, Math.floor(z.pewnosc * 10) / 10 + 0.05);
    const v = kub.get(b) ?? { n: 0, t: 0 };
    v.n++;
    if (z.status === 'wygrany') v.t++;
    kub.set(b, v);
  }

  return {
    kupony: lista.length,
    rozliczone: rozl.length,
    wygrane: rozl.filter((x) => x.k.status === 'wygrany').length,
    zdarzenia: { trafione: zd.filter((z) => z.status === 'wygrany').length, rozliczone: zd.length },
    stawki,
    bilans,
    roi: stawki ? bilans / stawki : 0,
    serie: { wygranych: maxW, przegranych: maxP },
    bilansWCzasie: [...poDniu].map(([dzien, b]) => ({ dzien, bilans: Math.round(b * 100) / 100 })),
    przedzialy: przedzialy.sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl', { numeric: true })),
    rynki: [...rynkiMapa].map(([nazwa, v]) => ({ nazwa, zdarzenia: v.n, skutecznosc: v.t / v.n })).sort((a, b) => b.zdarzenia - a.zdarzenia),
    kalibracja: [...kub].map(([p, v]) => ({ pewnosc: Math.round(p * 100) / 100, skutecznosc: v.t / v.n, n: v.n })).sort((a, b) => a.pewnosc - b.pewnosc),
  };
}
