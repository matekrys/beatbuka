// Statystyki historii kuponów. Prawdziwe liczy bramka (Etap 6, te same reguły);
// tu służą atrapie i testom: wypłata = stawka × (1 − podatek) × kurs, zwrot = stawka.
import type { FiltrKombinacji, FiltrZagrane, KuponZapisany, ModelKombinacji, Statystyki, TrybPodatku, WariantBb, WierszKombinacji } from '../bramka/typy';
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

/** Kupony pasujące do filtra kombinacji (cel lub przedział, model, próg, wariant BetBuildera, miejsce); puste pole = wszystkie. */
export function wKombinacji(k: Pick<KuponZapisany, 'przedzial' | 'model' | 'prog' | 'wariantBb' | 'miejsce'>, f?: FiltrKombinacji): boolean {
  if (!f) return true;
  if (f.przedzial && k.przedzial !== f.przedzial) return false;
  if (f.model && k.model !== f.model) return false;
  if (f.prog != null && (k.prog == null || Math.abs(k.prog - f.prog) > 1e-6)) return false;
  if (f.wariant && k.wariantBb !== f.wariant) return false;
  // kupony sprzed 2026-12-11 (bez miejsca) to najlepsze kupony swoich kombinacji
  if (f.miejsce != null && (k.miejsce ?? 0) !== f.miejsce) return false;
  return true;
}

/** Cele kursu kuponów apki od 2026-12-11 (jak CELE_APKI w bramce). */
export const CELE_APKI = ['~2,5', '~3,5', '~5'] as const;
/** Przedziały kuponów apki do 2026-12-10: w Historii jako filtr i grupy zestawienia, gdy mają kupony. */
export const PRZEDZIALY_APKI = ['2,5–3,5', '3,5–5', '5–10', '100+'] as const;
export const MODELE_APKI = ['stat', 'pokrycia'] as const;
export const PROGI_APKI = [0.7, 0.75, 0.8, 0.85, 0.9] as const;
export const WARIANTY_APKI = ['dowolny', 'tylko', 'bez'] as const;
export const MIEJSCA_APKI = [0, 1, 2] as const;

/**
 * Zestawienie kombinacji kuponów apki (te same reguły co bramka: GET /statystyki/kombinacje): 90 kombinacji od 2026-12-11
 * (cel × model × próg × wariant BetBuildera) i kombinacje sprzed tej daty, które mają kupony albo „brak kuponu”.
 * `miejsce` zawęża do najlepszego kuponu albo alternatywy. Szansa zapowiedziana = średnia szansa algorytmu z kuponów
 * wygranych i przegranych, faktyczna = odsetek wygranych wśród nich.
 */
export function policzKombinacje(
  kupony: KuponZapisany[],
  braki: { przedzial: string; model: string; prog: number; wariant?: string | null }[],
  tryb: TrybPodatku,
  miejsce: number | null = null,
): WierszKombinacji[] {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
  const klucz = (p: string, m: string, g: number, w: string | null | undefined) => `${p}|${m}|${Math.round(g * 100)}|${w ?? ''}`;
  type Komb = { przedzial: string; model: ModelKombinacji; prog: number; wariant: WariantBb | null };
  const siatka = new Map<string, Komb>();
  for (const p of CELE_APKI) for (const m of MODELE_APKI) for (const g of PROGI_APKI) for (const w of WARIANTY_APKI) siatka.set(klucz(p, m, g, w), { przedzial: p, model: m, prog: g, wariant: w });
  const zMiejsca = kupony.filter((k) => k.model && k.prog != null && (miejsce == null || (k.miejsce ?? 0) === miejsce));
  for (const k of zMiejsca) {
    const x = klucz(k.przedzial, k.model!, k.prog!, k.wariantBb);
    if (!siatka.has(x)) siatka.set(x, { przedzial: k.przedzial, model: k.model!, prog: k.prog!, wariant: k.wariantBb ?? null });
  }
  // „brak kuponu” dotyczy całej kombinacji, czyli miejsca najlepszego kuponu
  const brakiM = miejsce != null && miejsce !== 0 ? [] : braki;
  for (const b of brakiM) {
    const x = klucz(b.przedzial, b.model, b.prog, b.wariant);
    if (!siatka.has(x)) siatka.set(x, { przedzial: b.przedzial, model: b.model as ModelKombinacji, prog: b.prog, wariant: (b.wariant as WariantBb | null) ?? null });
  }
  return [...siatka.values()].map(({ przedzial, model, prog, wariant }): WierszKombinacji => {
    const ten = (x: { przedzial: string; model?: string | null; prog?: number | null }, w: string | null | undefined) =>
      x.przedzial === przedzial && x.model === model && x.prog != null && Math.abs(x.prog - prog) < 1e-6 && (w ?? null) === wariant;
    const lista = zMiejsca.filter((k) => ten(k, k.wariantBb));
    const rozl = lista.map((k) => ({ k, w: wyplata(k, tryb) })).filter((x): x is { k: KuponZapisany; w: number } => x.w != null);
    const wyg = rozl.filter((x) => x.k.status === 'wygrany');
    const prz = rozl.filter((x) => x.k.status === 'przegrany');
    const zSzansa = [...wyg, ...prz].filter((x) => x.k.szansa != null);
    const stawki = rozl.reduce((a, x) => a + x.k.stawka, 0);
    const bilans = rozl.reduce((a, x) => a + x.w - x.k.stawka, 0);
    return {
      przedzial, model, prog, wariant,
      kupony: lista.length,
      rozliczone: rozl.length,
      wygrane: wyg.length,
      przegrane: prz.length,
      otwarte: lista.length - rozl.length,
      braki: brakiM.filter((b) => ten(b, b.wariant)).length,
      skutecznosc: wyg.length + prz.length ? r4(wyg.length / (wyg.length + prz.length)) : null,
      bilans: r2(bilans),
      roi: stawki ? r4(bilans / stawki) : null,
      sredniKurs: lista.length ? r2(lista.reduce((a, k) => a + k.kurs, 0) / lista.length) : null,
      szansaZapowiedziana: zSzansa.length ? r4(zSzansa.reduce((a, x) => a + x.k.szansa!, 0) / zSzansa.length) : null,
      szansaFaktyczna: wyg.length + prz.length ? r4(wyg.length / (wyg.length + prz.length)) : null,
    };
  });
}
