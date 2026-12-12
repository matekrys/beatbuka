import type { KuponWyjscie, TrybPodatku } from "./kupony";
import { wyplata } from "./rozliczanie";

export function podatekWTrybie(k: { podatek: number }, tryb: TrybPodatku): number {
  return tryb === "jak" ? k.podatek : tryb === "12" ? 0.12 : 0;
}

/** Bilans kuponu w j w danym trybie podatku; null dla nierozliczonych. */
export function bilansKuponu(k: KuponWyjscie, tryb: TrybPodatku): number | null {
  const w = wyplata(k.status, k.stawka_j, podatekWTrybie(k, tryb), k.kurs_efektywny);
  return w === null ? null : w - k.stawka_j;
}

const PRZEDZIALY: [string, number, number][] = [
  ["poniżej 2,5", 1, 2.5],
  ["2,5–3,5", 2.5, 3.5],
  ["3,5–5", 3.5, 5],
  ["5–10", 5, 10],
  ["10–100", 10, 100],
  ["100+", 100, Infinity],
];

export function przedzialKursu(kurs: number): string {
  return PRZEDZIALY.find(([, od, do_]) => kurs >= od && kurs < do_)?.[0] ?? "100+";
}

interface Grupa {
  kupony: number;
  rozliczone: number;
  wygrane: number;
  przegrane: number;
  zwroty: number;
  stawki: number;
  bilans: number;
}

function pustaGrupa(): Grupa {
  return { kupony: 0, rozliczone: 0, wygrane: 0, przegrane: 0, zwroty: 0, stawki: 0, bilans: 0 };
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function r4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function wynikGrupy(g: Grupa) {
  return {
    kupony: g.kupony,
    rozliczone: g.rozliczone,
    wygrane: g.wygrane,
    przegrane: g.przegrane,
    zwroty: g.zwroty,
    skutecznosc: g.wygrane + g.przegrane ? r4(g.wygrane / (g.wygrane + g.przegrane)) : null,
    stawki: r2(g.stawki),
    bilans: r2(g.bilans),
    roi: g.stawki ? r4(g.bilans / g.stawki) : null,
  };
}

interface GrupaZdarzen {
  zdarzenia: number;
  wygrane: number;
  przegrane: number;
}

function wynikZdarzen(g: GrupaZdarzen) {
  return { ...g, skutecznosc: g.wygrane + g.przegrane ? r4(g.wygrane / (g.wygrane + g.przegrane)) : null };
}

/** Statystyki z listy kuponów (po stronie Workera, żeby strona dostała gotowe liczby). */
export function policzStatystyki(kupony: KuponWyjscie[], tryb: TrybPodatku) {
  const razem = pustaGrupa();
  const wgPrzedzialu = new Map<string, Grupa>();
  const zdarzeniaRazem: GrupaZdarzen = { zdarzenia: 0, wygrane: 0, przegrane: 0 };
  const wgKategorii = new Map<string, GrupaZdarzen>();
  const wgLigi = new Map<string, GrupaZdarzen>();
  const kalibracja = new Map<number, { n: number; suma: number; trafione: number }>();
  const dni = new Map<string, number>();
  let otwarte = 0;
  let reczne = 0;

  const rozliczone = kupony
    .filter((k) => k.status === "wygrany" || k.status === "przegrany" || k.status === "zwrot")
    .sort((a, b) => (a.rozliczono ?? "").localeCompare(b.rozliczono ?? "") || a.id - b.id);

  for (const k of kupony) {
    razem.kupony++;
    if (k.status === "otwarty") otwarte++;
    if (k.status === "reczne") reczne++;
    const p = przedzialKursu(k.kurs);
    const g = wgPrzedzialu.get(p) ?? pustaGrupa();
    g.kupony++;
    wgPrzedzialu.set(p, g);

    for (const z of k.zdarzenia) {
      if (z.wynik !== "wygrane" && z.wynik !== "przegrane") continue;
      const traf = z.wynik === "wygrane";
      for (const [mapa, klucz] of [
        [wgKategorii, z.kategoria],
        [wgLigi, z.liga ?? "bez ligi"],
      ] as const) {
        const gz = mapa.get(klucz) ?? { zdarzenia: 0, wygrane: 0, przegrane: 0 };
        gz.zdarzenia++;
        traf ? gz.wygrane++ : gz.przegrane++;
        mapa.set(klucz, gz);
      }
      zdarzeniaRazem.zdarzenia++;
      traf ? zdarzeniaRazem.wygrane++ : zdarzeniaRazem.przegrane++;
      if (z.pewnosc !== null) {
        const kosz = Math.min(Math.floor(z.pewnosc * 10), 9); // 0–10%, …, 90–100%
        const kk = kalibracja.get(kosz) ?? { n: 0, suma: 0, trafione: 0 };
        kk.n++;
        kk.suma += z.pewnosc;
        if (traf) kk.trafione++;
        kalibracja.set(kosz, kk);
      }
    }
  }

  let seriaW = 0;
  let seriaP = 0;
  let najW = 0;
  let najP = 0;
  for (const k of rozliczone) {
    const b = bilansKuponu(k, tryb)!;
    for (const g of [razem, wgPrzedzialu.get(przedzialKursu(k.kurs))!]) {
      g.rozliczone++;
      g.stawki += k.stawka_j;
      g.bilans += b;
      if (k.status === "wygrany") g.wygrane++;
      else if (k.status === "przegrany") g.przegrane++;
      else g.zwroty++;
    }
    const dzien = (k.rozliczono ?? "").slice(0, 10);
    dni.set(dzien, (dni.get(dzien) ?? 0) + b);
    if (k.status === "wygrany") {
      seriaW++;
      seriaP = 0;
    } else if (k.status === "przegrany") {
      seriaP++;
      seriaW = 0;
    }
    najW = Math.max(najW, seriaW);
    najP = Math.max(najP, seriaP);
  }

  let narastajaco = 0;
  const bilansWCzasie = [...dni.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dzien, b]) => {
      narastajaco += b;
      return { dzien, bilans_dnia: r2(b), bilans: r2(narastajaco) };
    });

  const kolejnosc = PRZEDZIALY.map(([n]) => n);
  return {
    podatek: tryb,
    kupony: { ...wynikGrupy(razem), otwarte, reczne },
    zdarzenia: wynikZdarzen(zdarzeniaRazem),
    serie: { najdluzsza_wygranych: najW, najdluzsza_przegranych: najP },
    bilans_w_czasie: bilansWCzasie,
    przedzialy: [...wgPrzedzialu.entries()]
      .sort(([a], [b]) => kolejnosc.indexOf(a) - kolejnosc.indexOf(b))
      .map(([przedzial, g]) => ({ przedzial, ...wynikGrupy(g) })),
    rynki: [...wgKategorii.entries()].map(([kategoria, g]) => ({ kategoria, ...wynikZdarzen(g) })).sort((a, b) => b.zdarzenia - a.zdarzenia),
    ligi: [...wgLigi.entries()].map(([liga, g]) => ({ liga, ...wynikZdarzen(g) })).sort((a, b) => b.zdarzenia - a.zdarzenia),
    kalibracja: [...kalibracja.entries()]
      .sort(([a], [b]) => a - b)
      .map(([kosz, k]) => ({ od: kosz / 10, do: (kosz + 1) / 10, zdarzenia: k.n, deklarowana: r4(k.suma / k.n), faktyczna: r4(k.trafione / k.n) })),
  };
}

// ---------- Zestawienie kombinacji kuponów apki (cel × model × próg × wariant BetBuildera) ----------

export interface BrakApki {
  przedzial: string;
  model: string;
  prog: number;
  wariant_bb?: string | null;
}

/**
 * Wiersze kombinacji: siatka `wymiary` (także puste, żeby było widać, które nie dały kuponu) i każda kombinacja z danych
 * spoza siatki (np. przedziały sprzed 2026-12-11, wariant_bb = null). Miejsca (najlepszy i alternatywy) sumują się
 * w jednym wierszu; zawęża je `miejsce`. Szansa zapowiedziana = średnia szansa algorytmu z rozliczonych kuponów
 * (wygrane i przegrane), faktyczna = odsetek wygranych w tych samych kuponach.
 */
export function kombinacjeApki(
  kupony: KuponWyjscie[],
  braki: BrakApki[],
  tryb: TrybPodatku,
  wymiary: { przedzialy: readonly string[]; modele: readonly string[]; progi: readonly number[]; warianty?: readonly (string | null)[] },
) {
  const klucz = (p: string, m: string, g: number, w: string | null | undefined) => `${p}|${m}|${Math.round(g * 100)}|${w ?? ""}`;
  type Wiersz = { przedzial: string; model: string; prog: number; wariant_bb: string | null; g: Grupa; otwarte: number; braki: number; sumaKursow: number; sumaSzans: number; zSzansa: number };
  const wiersze = new Map<string, Wiersz>();
  const nowy = (p: string, m: string, g: number, w: string | null): Wiersz => ({ przedzial: p, model: m, prog: g, wariant_bb: w, g: pustaGrupa(), otwarte: 0, braki: 0, sumaKursow: 0, sumaSzans: 0, zSzansa: 0 });
  for (const p of wymiary.przedzialy)
    for (const m of wymiary.modele)
      for (const g of wymiary.progi)
        for (const w of wymiary.warianty ?? [null]) wiersze.set(klucz(p, m, g, w), nowy(p, m, g, w));
  const wiersz = (p: string, m: string, g: number, w: string | null | undefined) => {
    const k = klucz(p, m, g, w);
    let x = wiersze.get(k);
    if (!x) wiersze.set(k, (x = nowy(p, m, g, w ?? null)));
    return x;
  };
  let bezKombinacji = 0;
  for (const k of kupony) {
    if (!(k.przedzial && k.model && k.prog != null)) {
      bezKombinacji++;
      continue;
    }
    const w = wiersz(k.przedzial, k.model, k.prog, k.wariant_bb);
    w.g.kupony++;
    w.sumaKursow += k.kurs;
    if (k.status === "otwarty" || k.status === "reczne") {
      w.otwarte++;
      continue;
    }
    const b = bilansKuponu(k, tryb)!;
    w.g.rozliczone++;
    w.g.stawki += k.stawka_j;
    w.g.bilans += b;
    if (k.status === "wygrany") w.g.wygrane++;
    else if (k.status === "przegrany") w.g.przegrane++;
    else w.g.zwroty++;
    if ((k.status === "wygrany" || k.status === "przegrany") && k.szansa != null) {
      w.sumaSzans += k.szansa;
      w.zSzansa++;
    }
  }
  for (const b of braki) wiersz(b.przedzial, b.model, b.prog, b.wariant_bb).braki++;
  return {
    kombinacje: [...wiersze.values()].map((w) => ({
      przedzial: w.przedzial,
      model: w.model,
      prog: w.prog,
      wariant_bb: w.wariant_bb,
      ...wynikGrupy(w.g),
      otwarte: w.otwarte,
      braki: w.braki,
      sredni_kurs: w.g.kupony ? r2(w.sumaKursow / w.g.kupony) : null,
      szansa_zapowiedziana: w.zSzansa ? r4(w.sumaSzans / w.zSzansa) : null,
      szansa_faktyczna: w.g.wygrane + w.g.przegrane ? r4(w.g.wygrane / (w.g.wygrane + w.g.przegrane)) : null,
    })),
    bez_kombinacji: bezKombinacji,
  }}
