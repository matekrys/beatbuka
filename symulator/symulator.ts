/**
 * Symulator meczu BeatBuki dla betbuildera (Etap 5). Bez zależności, działa w przeglądarce i w Node.
 *
 * Wejście: `mecze[].symulator` i wspólne `symulator` z typy.json (kontrakt: docs/kontrakty/typy.md).
 * Model (ten sam co w beatbuka/model/symulator.py):
 *   z ~ N(0, Σ) -> u = Φ(z)
 *   suma T  = F⁻¹_NB(μg+μa, k)(u_suma)
 *   Xg      = F⁻¹_BetaBin(T, π = μg/(μg+μa), φ)(u_udzial),  Xa = T − Xg
 *   połowy: każda jednostka trafia do 1. połowy z szansą p1.
 * Łączna szansa = Π pewności × P_sym(wszystkie) / Π P_sym(każde), obcięta do min(pewności).
 */

export type Wynik = "W" | "P" | "Z" | "PW" | "PP" | "RECZNIE";

export interface Zdarzenie {
  statystyka: string; // gole, rozne, kartki, strzaly, celne, faule, czerwone, spalone, obrony
  zakres: "mecz" | "1p" | "2p";
  podmiot: "suma" | "g" | "a";
  typ: string; // 1x2, podwojna, dnb, ou, handicap_azj, handicap_eur, btts, dokladny, parzyste, multi, polowa_mecz, ktora_polowa, kazda_pow
  wybor: string;
  linia: number | null;
}

export interface Rozklad {
  g: number;
  a: number;
  k: number | null;
  phi: number | null;
  p1: number;
  rho?: number;
}

export interface Wspolne {
  wersja: number;
  losowania: number;
  zmienne: string[];
  korelacje: number[][];
}

export type Statystyki = Record<string, number>;

// ---------------------------------------------------------------- losowanie
export function mulberry32(ziarno: number): () => number {
  let a = ziarno >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalna(los: () => number): () => number {
  let zapas: number | null = null;
  return () => {
    if (zapas !== null) {
      const z = zapas;
      zapas = null;
      return z;
    }
    let u = 0;
    while (u <= 1e-12) u = los();
    const v = los();
    const r = Math.sqrt(-2 * Math.log(u));
    zapas = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

/** Dystrybuanta rozkładu normalnego (W. J. Cody / erfc, błąd < 1e-7). */
export function phi(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
        t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? 1 - r / 2 : r / 2;
}

export function cholesky(a: number[][]): number[][] {
  const n = a.length;
  const l = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = a[i][j];
      for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
      if (i === j) l[i][j] = Math.sqrt(Math.max(s, 1e-12));
      else l[i][j] = s / l[j][j];
    }
  }
  return l;
}

// ---------------------------------------------------------------- rozkłady
/** Dystrybuanta sumy: Poisson (k = null) albo ujemny dwumianowy. */
export function cdfSumy(mu: number, k: number | null, maks = 400): number[] {
  const out: number[] = [];
  let p: number;
  if (k === null) {
    p = Math.exp(-mu);
  } else {
    const q = k / (k + mu);
    p = Math.exp(k * Math.log(q));
  }
  let s = 0;
  for (let x = 0; x < maks; x++) {
    s += p;
    out.push(Math.min(s, 1));
    if (s > 1 - 1e-10 && x > mu) break;
    p = k === null ? (p * mu) / (x + 1) : (p * (x + k) * (mu / (k + mu))) / (x + 1);
  }
  out[out.length - 1] = 1;
  return out;
}

function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const ci of c) ser += ci / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Dystrybuanta podziału sumy t: dwumianowy (phi = null) albo beta-dwumianowy. */
export function cdfPodzialu(t: number, pi: number, phi_: number | null): number[] {
  const out: number[] = [];
  let p: number;
  if (phi_ === null) {
    p = Math.pow(1 - pi, t);
  } else {
    const al = pi * phi_;
    const be = (1 - pi) * phi_;
    p = Math.exp(lgamma(t + be) + lgamma(al + be) - lgamma(be) - lgamma(t + al + be));
  }
  let s = 0;
  for (let x = 0; x <= t; x++) {
    s += p;
    out.push(Math.min(s, 1));
    if (x < t) {
      if (phi_ === null) p = (p * (t - x) * pi) / ((x + 1) * (1 - pi));
      else p = (p * (t - x) * (x + pi * phi_)) / ((x + 1) * (t - x - 1 + (1 - pi) * phi_));
    }
  }
  out[out.length - 1] = 1;
  return out;
}

function odwrotna(cdf: number[], u: number): number {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (cdf[m] >= u) hi = m;
    else lo = m + 1;
  }
  return lo;
}

const KOLUMNY: Record<string, [string, string]> = {
  gole: ["gole_g", "gole_a"], rozne: ["rozne_g", "rozne_a"], kartki: ["kartki_sb_g", "kartki_sb_a"],
  strzaly: ["strzaly_g", "strzaly_a"], celne: ["celne_g", "celne_a"], faule: ["faule_g", "faule_a"],
  czerwone: ["czerwone_g", "czerwone_a"], spalone: ["spalone_g", "spalone_a"], obrony: ["obrony_g", "obrony_a"],
  zolte: ["zolte_g", "zolte_a"], kartki_sb: ["kartki_sb_g", "kartki_sb_a"],
};

/** Losuje `n` meczów. Wynik: tablica statystyk w formacie wierszy historii (gole_g, gole_g_1p, ...). */
export function symuluj(mecz: Record<string, Rozklad>, wspolne: Wspolne, n: number, ziarno = 1): Statystyki[] {
  const los = mulberry32(ziarno);
  const norm = normalna(los);
  const staty = Object.keys(mecz).filter((s) => wspolne.zmienne.includes(`${s}_suma`));
  const inne = Object.keys(mecz).filter((s) => !wspolne.zmienne.includes(`${s}_suma`));
  const idx = staty.flatMap((s) => [wspolne.zmienne.indexOf(`${s}_suma`), wspolne.zmienne.indexOf(`${s}_udzial`)]);
  const sig = idx.map((i) => idx.map((j) => wspolne.korelacje[i][j]));
  const l = cholesky(sig);
  const pomoc = [...staty, ...inne].map((s) => {
    const p = mecz[s];
    const mt = Math.max(p.g + p.a, 1e-9);
    const k = s === "gole" ? null : p.k;
    const ph = s === "gole" ? null : p.phi;
    return { s, p, mt, pi: p.g / mt, cs: cdfSumy(mt, k), ph, podzialy: new Map<number, number[]>() };
  });
  const out: Statystyki[] = [];
  const d = idx.length;
  const e = new Array<number>(d);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < d; j++) e[j] = norm();
    const row: Statystyki = {};
    for (let j = 0; j < pomoc.length; j++) {
      const h = pomoc[j];
      let us: number;
      let uu: number;
      if (j < staty.length) {
        let z1 = 0;
        let z2 = 0;
        for (let k = 0; k <= 2 * j; k++) z1 += l[2 * j][k] * e[k];
        for (let k = 0; k <= 2 * j + 1; k++) z2 += l[2 * j + 1][k] * e[k];
        us = phi(z1);
        uu = phi(z2);
      } else {
        us = los();
        uu = los();
      }
      const t = odwrotna(h.cs, us);
      let xg = 0;
      if (t > 0) {
        let c = h.podzialy.get(t);
        if (!c) {
          c = cdfPodzialu(t, h.pi, h.ph);
          h.podzialy.set(t, c);
        }
        xg = odwrotna(c, uu);
      }
      const xa = t - xg;
      let g1 = 0;
      let a1 = 0;
      for (let x = 0; x < xg; x++) if (los() < h.p.p1) g1++;
      for (let x = 0; x < xa; x++) if (los() < h.p.p1) a1++;
      const [kg, ka] = KOLUMNY[h.s];
      row[kg] = xg;
      row[ka] = xa;
      row[`${kg}_1p`] = g1;
      row[`${ka}_1p`] = a1;
    }
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------- rozliczenie (port beatbuka/rozliczenie.py)
function para(st: Statystyki, statystyka: string, zakres: string): [number, number] | null {
  if (statystyka === "kartki") {
    const d = para(st, "kartki_sb", zakres);
    if (d) return d;
    const z = para(st, "zolte", zakres);
    const c = para(st, "czerwone", zakres);
    if (!z || !c || c[0] !== 0 || c[1] !== 0) return null;
    return z;
  }
  const kol = KOLUMNY[statystyka];
  if (!kol) return null;
  const [kg, ka] = kol;
  if (zakres === "mecz") {
    const g = st[kg];
    const a = st[ka];
    return g === undefined || a === undefined ? null : [g, a];
  }
  if (zakres === "1p") {
    const g = st[`${kg}_1p`];
    const a = st[`${ka}_1p`];
    return g === undefined || a === undefined ? null : [g, a];
  }
  const m = para(st, statystyka, "mecz");
  const p = para(st, statystyka, "1p");
  return m && p ? [m[0] - p[0], m[1] - p[1]] : null;
}

const wartosc = (pr: [number, number], podmiot: string) => (podmiot === "suma" ? pr[0] + pr[1] : podmiot === "g" ? pr[0] : pr[1]);
const x12 = (pr: [number, number]) => (pr[0] > pr[1] ? "1" : pr[1] > pr[0] ? "2" : "X");
const azj = (r: number): Wynik => (Math.abs(r) < 1e-9 ? "Z" : r > 0 ? "W" : "P");

function cwiartki(f: (l: number) => Wynik, linia: number): Wynik {
  const frac = Math.round((Math.abs(linia) % 0.5) * 100) / 100;
  if (frac === 0.25) {
    const w = new Set([f(linia - 0.25), f(linia + 0.25)]);
    if (w.size === 1 && w.has("W")) return "W";
    if (w.size === 1 && w.has("P")) return "P";
    if (w.has("W") && w.has("Z")) return "PW";
    if (w.has("P") && w.has("Z")) return "PP";
    return "Z";
  }
  return f(linia);
}

export function rozlicz(z: Zdarzenie, st: Statystyki): Wynik {
  if (z.typ === "ktora_polowa") {
    const p1 = para(st, z.statystyka, "1p");
    const m = para(st, z.statystyka, "mecz");
    if (!p1 || !m) return "RECZNIE";
    const s1 = wartosc(p1, z.podmiot);
    const s2 = wartosc(m, z.podmiot) - s1;
    const w = s1 > s2 ? "1p" : s2 > s1 ? "2p" : "X";
    return z.wybor === w ? "W" : "P";
  }
  if (z.typ === "polowa_mecz") {
    const p1 = para(st, z.statystyka, "1p");
    const m = para(st, z.statystyka, "mecz");
    if (!p1 || !m) return "RECZNIE";
    return z.wybor === `${x12(p1)}/${x12(m)}` ? "W" : "P";
  }
  const pr = para(st, z.statystyka, z.zakres);
  if (!pr) return "RECZNIE";
  const [g, a] = pr;
  switch (z.typ) {
    case "1x2":
      return z.wybor === x12(pr) ? "W" : "P";
    case "podwojna":
      return z.wybor.includes(x12(pr)) ? "W" : "P";
    case "dnb": {
      const w = x12(pr);
      return w === "X" ? "Z" : w === z.wybor ? "W" : "P";
    }
    case "ou": {
      if (z.linia === null) return "RECZNIE";
      const v = wartosc(pr, z.podmiot);
      const f = (l: number): Wynik => {
        const r = azj(v - l);
        return z.wybor === "pow" ? r : r === "W" ? "P" : r === "P" ? "W" : "Z";
      };
      return cwiartki(f, z.linia);
    }
    case "handicap_azj": {
      if (z.linia === null) return "RECZNIE";
      const f = (l: number): Wynik => (z.wybor === "1" ? azj(g + l - a) : azj(a + l - g));
      return cwiartki(f, z.linia);
    }
    case "handicap_eur":
      if (z.linia === null) return "RECZNIE";
      return z.wybor === x12([g + z.linia, a]) ? "W" : "P";
    case "kazda_pow": {
      if (z.linia === null) return "RECZNIE";
      const obie = g > z.linia && a > z.linia;
      return (z.wybor === "tak") === obie ? "W" : "P";
    }
    case "btts":
      return (z.wybor === "tak") === (g > 0 && a > 0) ? "W" : "P";
    case "dokladny":
      return z.wybor === `${g}:${a}` ? "W" : "P";
    case "parzyste":
      return (z.wybor === "parz") === (wartosc(pr, z.podmiot) % 2 === 0) ? "W" : "P";
    case "multi": {
      const v = wartosc(pr, z.podmiot);
      let lo: number;
      let hi: number;
      if (z.wybor.endsWith("+")) {
        lo = Number(z.wybor.slice(0, -1));
        hi = Infinity;
      } else {
        const [x, y] = z.wybor.split("-");
        lo = Number(x);
        hi = y === undefined || y === "" ? lo : Number(y);
      }
      return v >= lo && v <= hi ? "W" : "P";
    }
    default:
      return "RECZNIE";
  }
}

// ---------------------------------------------------------------- łączna szansa
export interface WynikLaczny {
  szansa: number;
  wspolczynnik: number;
  pSymRazem: number;
  pSymKazde: number[];
}

/**
 * Łączna szansa zdarzeń z jednego meczu (betbuilder).
 * `zdarzenia[i].pewnosc` to `pewnosc` z typy.json (skalibrowana, z rynkiem).
 */
export function szansaLaczna(
  zdarzenia: { zdarzenie: Zdarzenie; pewnosc: number }[],
  mecz: Record<string, Rozklad>,
  wspolne: Wspolne,
  opcje: { losowania?: number; ziarno?: number } = {},
): WynikLaczny {
  const n = opcje.losowania ?? wspolne.losowania ?? 20000;
  const probka = symuluj(mecz, wspolne, n, opcje.ziarno ?? 1);
  const traf = zdarzenia.map(() => 0);
  let razem = 0;
  for (const st of probka) {
    let wszystkie = true;
    zdarzenia.forEach((z, i) => {
      const w = rozlicz(z.zdarzenie, st);
      const ok = w === "W" || w === "PW";
      if (ok) traf[i]++;
      else wszystkie = false;
    });
    if (wszystkie) razem++;
  }
  const pKazde = traf.map((t) => t / n);
  const pRazem = razem / n;
  const iloczynSym = pKazde.reduce((x, y) => x * y, 1);
  const wsp = pRazem / Math.max(iloczynSym, 1e-12);
  const iloczyn = zdarzenia.reduce((x, z) => x * z.pewnosc, 1);
  const minimum = Math.min(...zdarzenia.map((z) => z.pewnosc));
  return { szansa: Math.min(iloczyn * wsp, minimum), wspolczynnik: wsp, pSymRazem: pRazem, pSymKazde: pKazde };
}

/** Zdarzenie z wiersza typy.json: rynek z `rynki`, wybór i linia z kolumn 1–2. */
export function zdarzenieZTypu(
  rynki: Record<string, { stat: string; zakres: string; podmiot: string; typ: string }>,
  typ: [number, string, number | null, ...unknown[]],
): Zdarzenie {
  const r = rynki[String(typ[0])];
  return {
    statystyka: r.stat,
    zakres: r.zakres as Zdarzenie["zakres"],
    podmiot: r.podmiot as Zdarzenie["podmiot"],
    typ: r.typ,
    wybor: typ[1],
    linia: typ[2],
  };
}
