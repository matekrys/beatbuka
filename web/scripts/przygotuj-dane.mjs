#!/usr/bin/env node
// Przygotowanie danych strony: z plików Etapu 2 (gałąź `dane`) i magazynu historii (main)
// składa odchudzone pliki w web/public/dane/:
//   indeks.json         lista meczów, ligi, ranking typów, świeżość
//   mecz/<sb_id>.json   wszystkie rynki meczu, forma, średnie, H2H
//   swiezosc.json       dla bramki (format z planu Etapu 6)
//
// Użycie: node scripts/przygotuj-dane.mjs --wejscie <katalog z oferta.json> --historia <data/historia>
//                                          --ligi <config/ligi.toml> --wyjscie public/dane
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  STATY, wczytajHistorie, zbudujIndeks, kluczeDruzyny, meczeDruzyny, obroc,
} from './lib/historia.mjs';
import { trafia, bezMarzy, kluczGrupy, pelnaGrupa, para } from './lib/zdarzenia.mjs';

const KURS_MIN = 1.15;
const KURS_MAX = 15;
const NA_MECZ = 40;
const H2H_LAT = 5;

// ----------------------------------------------------------------- wejście

const czytajJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);

export function wczytajLigi(sciezka) {
  const ligi = {};
  if (!existsSync(sciezka)) return ligi;
  const bloki = readFileSync(sciezka, 'utf8').split('[[liga]]').slice(1);
  for (const b of bloki) {
    const pole = (n) => b.match(new RegExp(`^${n}\\s*=\\s*"([^"]*)"`, 'm'))?.[1];
    const k = pole('klucz');
    if (k) ligi[k] = { nazwa: pole('nazwa') ?? k, statystyki: pole('statystyki') ?? 'brak' };
  }
  return ligi;
}

// ----------------------------------------------------------------- historia meczu

function wynikDruzyny(m, strona) {
  const [g, a] = m.gole;
  const za = strona === 'g' ? g : a;
  const przeciw = strona === 'g' ? a : g;
  return za > przeciw ? 'W' : za < przeciw ? 'P' : 'R';
}

/** Mecz w perspektywie drużyny do zakładki Forma. */
function wierszFormy(m, strona) {
  const o = obroc(m, strona, 'g'); // g = drużyna
  const staty = {};
  for (const s of STATY) if (o[s]) staty[s] = o[s];
  return {
    data: m.data,
    liga: m.liga,
    dom: strona === 'g',
    rywal: strona === 'g' ? m.gosc : m.gospodarz,
    wynik: wynikDruzyny(m, strona),
    gole: o.gole,
    gole_1p: o.gole_1p ?? null,
    staty,
  };
}

function srednieDruzyny(lista) {
  const out = {};
  for (const s of STATY) {
    const z = lista.map(({ m, strona }) => obroc(m, strona, 'g')[s]).filter(Boolean);
    if (!z.length) continue;
    out[s] = {
      za: z.reduce((a, x) => a + x[0], 0) / z.length,
      przeciw: z.reduce((a, x) => a + x[1], 0) / z.length,
      n: z.length,
    };
  }
  return out;
}

function sredniaLigi(mecze, liga, przed) {
  const odRoku = new Date(Date.parse(przed) - 365 * 86_400_000).toISOString();
  const lm = mecze.filter((m) => m.liga === liga && (m.start_utc ?? m.data) < przed && (m.start_utc ?? m.data) > odRoku);
  const out = {};
  for (const s of STATY) {
    const z = lm.map((m) => m[s]).filter(Boolean);
    if (z.length < 20) continue;
    out[s] = { druzyna: z.reduce((a, x) => a + x[0] + x[1], 0) / z.length / 2, n: z.length };
  }
  return out;
}

// ----------------------------------------------------------------- typy

function policzPokrycia(rynek, wybor, linia, kontekst) {
  const licz = (lista) => {
    let t = 0;
    let n = 0;
    for (const m of lista) {
      const w = trafia(rynek, wybor, linia, m);
      if (w == null) continue;
      n += 1;
      if (w) t += 1;
    }
    return n ? [t, n] : null;
  };
  const p = {
    g: licz(kontekst.g10),
    a: licz(kontekst.a10),
    g_dom: licz(kontekst.gDom),
    a_wyj: licz(kontekst.aWyj),
    h2h: licz(kontekst.h2h),
    srednia: null,
  };
  if (rynek.typ === 'ou' || rynek.typ === 'parzyste' || rynek.typ === 'multi') {
    const v = [...kontekst.g10, ...kontekst.a10]
      .map((m) => para(m, rynek.stat, rynek.zakres))
      .filter(Boolean)
      .map((pr) => (rynek.podmiot === 'g' ? pr[0] : rynek.podmiot === 'a' ? pr[1] : pr[0] + pr[1]));
    if (v.length) p.srednia = Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100;
  }
  if (!p.g && !p.a && !p.h2h) return null;
  return p;
}

/** Pewność rynkowa dla wszystkich kursów meczu: Map(indeks kursu → pewność). */
function pewnosciRynkowe(kursy, rynki) {
  const grupy = new Map();
  kursy.forEach(([r, w, l, k], i) => {
    const ryn = rynki[r];
    if (!ryn || !(k > 1)) return;
    const kl = kluczGrupy(r, ryn, w, l);
    if (!grupy.has(kl)) grupy.set(kl, { ryn, idx: [] });
    grupy.get(kl).idx.push(i);
  });
  const out = new Map();
  for (const { ryn, idx } of grupy.values()) {
    const ile = pelnaGrupa(ryn);
    const k = idx.map((i) => kursy[i][3]);
    const sumaOdw = k.reduce((a, x) => a + 1 / x, 0);
    if (ile > 0 && idx.length !== ile) continue;
    if (ile === 0 && sumaOdw < 1) continue; // niepełna lista wyników
    const mnoz = ryn.typ === 'podwojna' ? 2 : 1;
    bezMarzy(k).forEach((p, j) => out.set(idx[j], Math.min(0.999, p * mnoz)));
  }
  return out;
}

/** Typy modelu (Etap 3), gdy są. Kształt dopasujemy do docs/kontrakty/typy.md. */
function typyModelu(plik) {
  const t = czytajJson(plik);
  if (!t) return null;
  const mapa = new Map();
  for (const x of t.typy ?? []) {
    mapa.set(`${x.mecz}|${x.rynek}|${x.wybor}|${x.linia ?? ''}`, x);
  }
  return mapa;
}

const zaokr = (x) => (x == null ? null : Math.round(x * 10000) / 10000);

// ----------------------------------------------------------------- główna

export function przygotuj({ wejscie, historia, ligi: ligiPlik, wyjscie, teraz = new Date() }) {
  const oferta = czytajJson(join(wejscie, 'oferta.json'));
  if (!oferta) throw new Error(`brak ${join(wejscie, 'oferta.json')}`);
  const przebieg = czytajJson(join(wejscie, 'przebieg.json')) ?? {};
  const migawka = czytajJson(join(wejscie, 'migawka-kursow.json'));
  const model = typyModelu(join(wejscie, 'typy.json'));
  const ligi = wczytajLigi(ligiPlik);
  const mecze = wczytajHistorie(historia);
  const idx = zbudujIndeks(mecze);

  rmSync(join(wyjscie, 'mecz'), { recursive: true, force: true });
  mkdirSync(join(wyjscie, 'mecz'), { recursive: true });

  const indeksMecze = [];
  const indeksTypy = [];
  const rynkiUzyte = {};

  for (const mo of oferta.mecze) {
    const id = String(mo.sb_id);
    const start = mo.start_utc;
    const hg = meczeDruzyny(mecze, idx, kluczeDruzyny(mo, 'g'), start);
    const ha = meczeDruzyny(mecze, idx, kluczeDruzyny(mo, 'a'), start);

    // H2H: wspólne mecze z ostatnich lat
    const graniczna = new Date(Date.parse(start) - H2H_LAT * 365.25 * 86_400_000).toISOString().slice(0, 10);
    const zbA = new Set(ha.map(({ m }) => m));
    const h2hSurowe = hg.filter(({ m }) => zbA.has(m) && m.data >= graniczna);

    const kontekst = {
      g10: hg.slice(0, 10).map(({ m, strona }) => obroc(m, strona, 'g')),
      a10: ha.slice(0, 10).map(({ m, strona }) => obroc(m, strona, 'a')),
      gDom: hg.filter(({ strona }) => strona === 'g').slice(0, 5).map(({ m }) => m),
      aWyj: ha.filter(({ strona }) => strona === 'a').slice(0, 5).map(({ m }) => m),
      h2h: h2hSurowe.map(({ m, strona }) => obroc(m, strona, 'g')),
    };

    const pew = pewnosciRynkowe(mo.kursy, oferta.rynki);
    const typy = mo.kursy.map(([r, w, l, k, c], i) => {
      const ryn = oferta.rynki[r];
      rynkiUzyte[r] = ryn;
      const mm = model?.get(`${id}|${r}|${w}|${l ?? ''}`);
      return {
        rynek: r,
        wybor: w,
        linia: l,
        kurs: k,
        laczony: c === 1,
        pewnosc: mm ? mm.pewnosc : zaokr(pew.get(i)),
        ...(mm?.ostrzezenie ? { ostrzezenie: mm.ostrzezenie } : {}),
        pokrycia: mm?.pokrycia ?? (ryn ? policzPokrycia(ryn, w, l, kontekst) : null),
      };
    });

    const k1x2 = (w) => mo.kursy.find(([r, ww]) => oferta.rynki[r]?.typ === '1x2' && oferta.rynki[r]?.zakres === 'mecz' && oferta.rynki[r]?.stat === 'gole' && ww === w)?.[3] ?? null;
    const naglowek = {
      id,
      liga: mo.liga,
      start_utc: start,
      gospodarz: mo.gospodarz,
      gosc: mo.gosc,
      kursy_1x2: [k1x2('1'), k1x2('X'), k1x2('2')],
      pinnacle: Boolean(migawka?.mecze?.[id]),
      historia: { g: hg.length, a: ha.length, h2h: h2hSurowe.length },
      staty_ligi: ligi[mo.liga]?.statystyki ?? 'brak',
    };

    const ranking = typy
      .filter((t) => t.pewnosc != null && t.kurs >= KURS_MIN && t.kurs <= KURS_MAX)
      .sort((x, y) => y.pewnosc - x.pewnosc)
      .slice(0, NA_MECZ);
    for (const t of ranking) indeksTypy.push({ mecz: id, ...t });
    indeksMecze.push({ ...naglowek, typow: ranking.length });

    const plik = {
      format: 1,
      mecz: naglowek,
      typy,
      forma: {
        g: hg.slice(0, 20).map(({ m, strona }) => wierszFormy(m, strona)),
        a: ha.slice(0, 20).map(({ m, strona }) => wierszFormy(m, strona)),
      },
      srednie: {
        g: srednieDruzyny(hg.slice(0, 10)),
        a: srednieDruzyny(ha.slice(0, 10)),
        liga: sredniaLigi(mecze, mo.liga, start),
      },
      h2h: h2hSurowe.map(({ m, strona }) => ({
        data: m.data,
        liga: m.liga,
        gospodarz: m.gospodarz,
        gosc: m.gosc,
        gole: m.gole,
        gole_1p: m.gole_1p,
        staty: Object.fromEntries(STATY.filter((s) => s !== 'gole' && m[s]).map((s) => [s, m[s]])),
        nasz_gospodarz_u_siebie: strona === 'g',
      })),
      rynki: Object.fromEntries([...new Set(mo.kursy.map(([r]) => r))].map((r) => [r, oferta.rynki[r]])),
    };
    writeFileSync(join(wyjscie, 'mecz', `${id}.json`), JSON.stringify(plik));
  }

  indeksMecze.sort((x, y) => x.start_utc.localeCompare(y.start_utc));
  const daneUtc = przebieg.czas_utc ? new Date(przebieg.czas_utc).toISOString().replace('.000Z', 'Z') : oferta.wygenerowano;
  const indeks = {
    format: 1,
    wygenerowano: teraz.toISOString().replace(/\.\d+Z$/, 'Z'),
    dane_utc: daneUtc,
    migawka_dzien: migawka?.data ?? null,
    zrodlo_typow: model ? 'model' : 'rynek',
    ligi: Object.fromEntries(Object.entries(ligi).map(([k, v]) => [k, v.nazwa])),
    rynki: rynkiUzyte,
    mecze: indeksMecze,
    typy: indeksTypy,
    bledy: [
      ...(przebieg.superbet?.bledy ?? []),
      ...(przebieg.fd?.bledy ?? []),
      ...(przebieg.apif?.bledy ?? []),
      ...(przebieg.oddspapi?.bledy ?? []),
    ].map(String),
  };
  writeFileSync(join(wyjscie, 'indeks.json'), JSON.stringify(indeks));

  const za24 = teraz.getTime() + 24 * 3_600_000;
  const swiezosc = {
    format: 1,
    dane_utc: daneUtc,
    migawka_dzien: migawka?.data ?? null,
    mecze: indeksMecze
      .filter((m) => Date.parse(m.start_utc) > teraz.getTime() && Date.parse(m.start_utc) <= za24)
      .map((m) => ({ id: m.id, nazwa: `${m.gospodarz} – ${m.gosc}`, start_utc: m.start_utc, sklady: false })),
  };
  writeFileSync(join(wyjscie, 'swiezosc.json'), JSON.stringify(swiezosc));
  return { mecze: indeksMecze.length, typy: indeksTypy.length, historia: mecze.length, zrodlo: indeks.zrodlo_typow };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      wejscie: { type: 'string', default: '../_dane/data/wyjscie' },
      historia: { type: 'string', default: '../data/historia' },
      ligi: { type: 'string', default: '../config/ligi.toml' },
      wyjscie: { type: 'string', default: 'public/dane' },
    },
  });
  const w = resolve(values.wyjscie);
  mkdirSync(w, { recursive: true });
  const wynik = przygotuj({ wejscie: resolve(values.wejscie), historia: resolve(values.historia), ligi: resolve(values.ligi), wyjscie: w });
  console.log(`Gotowe: ${wynik.mecze} meczów, ${wynik.typy} typów w rankingu, ${wynik.historia} meczów historii, typy: ${wynik.zrodlo}.`);
}
