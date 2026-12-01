#!/usr/bin/env node
// TYLKO DO PODGLĄDU LOKALNEGO I ZRZUTÓW. Nie jest używane w workflow strony.
// Dopóki Etap 3 nie opublikuje typy.json i mecze/<id>.json na gałęzi `dane`, ten skrypt składa
// pliki w formacie kontraktu (docs/kontrakty/typy.md) z oferty i magazynu historii:
// pewność = kurs Superbetu bez marży, pokrycia, forma, H2H i średnie policzone prosto z data/historia.
// Prawdziwe liczby modelu zastępują to w całości.
//
// Użycie: node scripts/dev/dane-podgladu.mjs --wejscie <katalog z oferta.json> --historia ../data/historia --wyjscie <katalog>
//         node scripts/przygotuj-dane.mjs --wejscie <ten katalog>
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { typyZOferty } from '../przygotuj-dane.mjs';
import { STATY, kluczeDruzyny, meczeDruzyny, obroc, wczytajHistorie, zbudujIndeks } from './historia.mjs';
import { trafia } from './zdarzenia.mjs';

const czytajJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const r2 = (x) => Math.round(x * 100) / 100;

export function wczytajLigi(sciezka) {
  const ligi = {};
  if (!existsSync(sciezka)) return ligi;
  for (const b of readFileSync(sciezka, 'utf8').split('[[liga]]').slice(1)) {
    const pole = (n) => b.match(new RegExp(`^${n}\\s*=\\s*"([^"]*)"`, 'm'))?.[1];
    const k = pole('klucz');
    if (k) ligi[k] = { nazwa: pole('nazwa') ?? k, statystyki: (pole('statystyki') ?? 'brak') !== 'brak' };
  }
  return ligi;
}

function licz(rynek, wybor, linia, lista) {
  let t = 0;
  let n = 0;
  for (const m of lista) {
    const w = trafia(rynek, wybor, linia, m);
    if (w == null) continue;
    n += 1;
    if (w) t += 1;
  }
  return [t, n];
}

function wierszFormy(m, strona) {
  const o = obroc(m, strona, 'g');
  const [za, przeciw] = o.gole;
  const w = { data: m.data, liga: m.liga, dom: strona === 'g', rywal: strona === 'g' ? m.gosc : m.gospodarz, wynik: za > przeciw ? 'W' : za < przeciw ? 'P' : 'R', gole_1p: o.gole_1p ?? null };
  for (const s of ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone', 'obrony']) w[s] = o[s] ?? null;
  return w;
}

function srednie(lista, dom) {
  const z = (s, l) => l.map(({ m, strona }) => obroc(m, strona, 'g')[s]).filter(Boolean);
  const out = {};
  for (const s of STATY) {
    const v = z(s, lista.slice(0, 10));
    if (!v.length) continue;
    const vm = z(s, lista.filter((x) => (x.strona === 'g') === dom).slice(0, 5));
    const sr = (a, i) => (a.length ? r2(a.reduce((x, p) => x + p[i], 0) / a.length) : null);
    out[s] = dom
      ? { za: sr(v, 0), przeciw: sr(v, 1), za_dom: sr(vm, 0), przeciw_dom: sr(vm, 1), n: v.length, n_dom: vm.length }
      : { za: sr(v, 0), przeciw: sr(v, 1), za_wyj: sr(vm, 0), przeciw_wyj: sr(vm, 1), n: v.length, n_wyj: vm.length };
  }
  return out;
}

export function danePodgladu({ wejscie, historia, ligi: ligiPlik, wyjscie }) {
  const oferta = czytajJson(join(wejscie, 'oferta.json'));
  const t = typyZOferty(oferta);
  t.ligi = wczytajLigi(ligiPlik);
  const migawka = czytajJson(join(wejscie, 'migawka-kursow.json'));
  t.rynek_z = migawka ? { data: migawka.data, buk: migawka.buk } : null;
  const mecze = wczytajHistorie(historia);
  const idx = zbudujIndeks(mecze);
  mkdirSync(join(wyjscie, 'mecze'), { recursive: true });

  t.mecze.forEach((tm, i) => {
    const mo = oferta.mecze[i];
    const hg = meczeDruzyny(mecze, idx, kluczeDruzyny(mo, 'g'), mo.start_utc);
    const ha = meczeDruzyny(mecze, idx, kluczeDruzyny(mo, 'a'), mo.start_utc);
    const zbA = new Set(ha.map(({ m }) => m));
    const graniczna = new Date(Date.parse(mo.start_utc) - 5 * 365.25 * 86_400_000).toISOString().slice(0, 10);
    const h2h = hg.filter(({ m }) => zbA.has(m) && m.data >= graniczna);
    const og = hg.map(({ m, strona }) => obroc(m, strona, 'g'));
    const oa = ha.map(({ m, strona }) => obroc(m, strona, 'a'));
    const gDom = hg.filter((x) => x.strona === 'g').slice(0, 5).map(({ m }) => m);
    const aWyj = ha.filter((x) => x.strona === 'a').slice(0, 5).map(({ m }) => m);
    const oh = h2h.map(({ m, strona }) => obroc(m, strona, 'g'));
    tm.dane = { statystyki: t.ligi[mo.liga]?.statystyki ? 'pelne' : 'tylko_gole', rynek: Boolean(migawka?.mecze?.[String(mo.sb_id)]), mecze_g: hg.length, mecze_a: ha.length, uwagi: [] };
    for (const w of tm.typy) {
      const ryn = oferta.rynki[w[0]];
      if (!ryn) continue;
      const p = [licz(ryn, w[1], w[2], og.slice(0, 5)), licz(ryn, w[1], w[2], og.slice(0, 10)), licz(ryn, w[1], w[2], gDom), licz(ryn, w[1], w[2], oa.slice(0, 5)), licz(ryn, w[1], w[2], oa.slice(0, 10)), licz(ryn, w[1], w[2], aWyj), licz(ryn, w[1], w[2], oh)];
      if (p[1][1] + p[4][1] + p[6][1] > 0) w[13] = p.flat();
    }
    const staty = {};
    const sg = srednie(hg, true);
    const sa = srednie(ha, false);
    const odRoku = new Date(Date.parse(mo.start_utc) - 365 * 86_400_000).toISOString();
    const lm = mecze.filter((m) => m.liga === mo.liga && (m.start_utc ?? m.data) < mo.start_utc && (m.start_utc ?? m.data) > odRoku);
    for (const s of ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone', 'obrony']) {
      if (!sg[s] && !sa[s]) {
        staty[s] = null;
        continue;
      }
      const l = lm.map((m) => m[s]).filter(Boolean);
      staty[s] = {
        g: sg[s] ?? null,
        a: sa[s] ?? null,
        liga: l.length >= 20 ? { gospodarz: r2(l.reduce((x, p) => x + p[0], 0) / l.length), gosc: r2(l.reduce((x, p) => x + p[1], 0) / l.length), n: l.length } : null,
        model: null,
        rynek: null,
        koncowe: null,
      };
    }
    writeFileSync(join(wyjscie, 'mecze', `${mo.sb_id}.json`), JSON.stringify({
      format: 1, id: mo.sb_id, liga: mo.liga, start_utc: mo.start_utc, gospodarz: mo.gospodarz, gosc: mo.gosc,
      historia: { g: mo.dopasowania?.fd?.gospodarz ?? mo.gospodarz, a: mo.dopasowania?.fd?.gosc ?? mo.gosc },
      forma: { g: hg.slice(0, 10).map(({ m, strona }) => wierszFormy(m, strona)), a: ha.slice(0, 10).map(({ m, strona }) => wierszFormy(m, strona)) },
      h2h: h2h.map(({ m }) => {
        const o = { data: m.data, liga: m.liga, gospodarz: m.gospodarz, gosc: m.gosc, gole_1p: m.gole_1p ?? null };
        for (const s of ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone', 'obrony']) o[s] = m[s] ?? null;
        return o;
      }),
      statystyki: staty,
    }));
  });
  writeFileSync(join(wyjscie, 'typy.json'), JSON.stringify(t));
  for (const f of ['przebieg.json']) if (existsSync(join(wejscie, f))) copyFileSync(join(wejscie, f), join(wyjscie, f));
  return t.mecze.length;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { wejscie: { type: 'string' }, historia: { type: 'string', default: '../data/historia' }, ligi: { type: 'string', default: '../config/ligi.toml' }, wyjscie: { type: 'string' } } });
  const n = danePodgladu({ wejscie: resolve(values.wejscie), historia: resolve(values.historia), ligi: resolve(values.ligi), wyjscie: resolve(values.wyjscie) });
  console.log(`Dane podglądu (atrapa Etapu 3): ${n} meczów → ${values.wyjscie}`);
}
