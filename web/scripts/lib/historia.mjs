// Magazyn historii (data/historia/<liga>/<sezon>.csv) → mecze w perspektywie drużyny.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/** Statystyki z CSV, które pokazujemy i oceniamy. kartki = punktacja Superbetu. */
export const STATY = ['gole', 'rozne', 'kartki', 'strzaly', 'celne', 'faule', 'spalone', 'obrony', 'zolte', 'czerwone'];

const num = (s) => (s === '' || s == null ? null : Number(s));

function paraZ(w, nazwa) {
  const g = num(w[`${nazwa}_g`]);
  const a = num(w[`${nazwa}_a`]);
  return g == null || a == null ? null : [g, a];
}

/** Kartki wg Superbetu: kolumna kartki_sb, a gdy pusta, żółte + 2 × czerwone (przybliżenie dla football-data). */
function kartki(w, suf) {
  const sb = paraZ(w, `kartki_sb${suf}`);
  if (sb) return sb;
  const z = paraZ(w, `zolte${suf}`);
  const c = paraZ(w, `czerwone${suf}`);
  if (!z) return null;
  return [z[0] + 2 * (c?.[0] ?? 0), z[1] + 2 * (c?.[1] ?? 0)];
}

export function parsujCsv(tekst) {
  const linie = tekst.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const nag = linie[0].split(',');
  return linie.slice(1).map((l) => {
    const p = l.split(',');
    const o = {};
    nag.forEach((n, i) => (o[n] = p[i] ?? ''));
    return o;
  });
}

/** Wiersz CSV → mecz z parami [g, a]. */
export function meczZWiersza(w) {
  const m = {
    data: w.data,
    start_utc: w.start_utc || null,
    liga: w.liga,
    gospodarz: w.gospodarz,
    gosc: w.gosc,
    zrodlo: w.zrodlo,
    gid: w.apif_gid || null,
    aid: w.apif_aid || null,
    kursy: w.kurs_1 ? [num(w.kurs_1), num(w.kurs_x), num(w.kurs_2)] : null,
  };
  for (const s of STATY) {
    if (s === 'kartki') continue;
    m[s] = paraZ(w, s);
    m[`${s}_1p`] = paraZ(w, `${s}_1p`);
  }
  m.kartki = kartki(w, '');
  m.kartki_1p = kartki(w, '_1p');
  return m;
}

export function wczytajHistorie(katalog) {
  const mecze = [];
  if (!existsSync(katalog)) return mecze;
  for (const liga of readdirSync(katalog)) {
    const kat = join(katalog, liga);
    let pliki;
    try {
      pliki = readdirSync(kat).filter((f) => f.endsWith('.csv'));
    } catch {
      continue;
    }
    for (const f of pliki) {
      for (const w of parsujCsv(readFileSync(join(kat, f), 'utf8'))) {
        if (w.gole_g === '' || w.gole_a === '') continue; // mecz bez wyniku
        mecze.push(meczZWiersza(w));
      }
    }
  }
  mecze.sort((x, y) => (y.start_utc ?? y.data).localeCompare(x.start_utc ?? x.data));
  return mecze;
}

/** Kraj ligi: nazwy football-data są unikalne w obrębie kraju (liga i puchar). */
export const kraj = (liga) => (liga.startsWith('puchar-') ? liga.slice(7) : liga.split('-')[0]);

/** Klucze tożsamości drużyny w wierszu historii. */
function kluczeWiersza(m, strona) {
  const k = [];
  const apif = strona === 'g' ? m.gid : m.aid;
  if (apif) k.push(`apif:${apif}`);
  if (m.zrodlo.includes('fd')) k.push(`fd:${kraj(m.liga)}:${strona === 'g' ? m.gospodarz : m.gosc}`);
  return k;
}

export function zbudujIndeks(mecze) {
  const idx = new Map();
  mecze.forEach((m, i) => {
    for (const strona of ['g', 'a']) {
      for (const k of kluczeWiersza(m, strona)) {
        if (!idx.has(k)) idx.set(k, []);
        idx.get(k).push({ i, strona });
      }
    }
  });
  return idx;
}

/** Klucze drużyny z meczu oferty (dopasowania Etapu 2). */
export function kluczeDruzyny(meczOferty, strona) {
  const k = [];
  const ap = meczOferty.dopasowania?.apif;
  const id = ap ? (strona === 'g' ? ap.gid : ap.aid) : null;
  if (id) k.push(`apif:${id}`);
  const fd = meczOferty.dopasowania?.fd;
  if (fd) k.push(`fd:${kraj(meczOferty.liga)}:${strona === 'g' ? fd.gospodarz : fd.gosc}`);
  return k;
}

/** Mecze drużyny przed `przed` (najnowsze pierwsze), bez duplikatów: [{m, strona}]. */
export function meczeDruzyny(mecze, idx, klucze, przed) {
  const widziane = new Map();
  for (const k of klucze) for (const r of idx.get(k) ?? []) if (!widziane.has(r.i)) widziane.set(r.i, r);
  return [...widziane.values()]
    .sort((x, y) => x.i - y.i)
    .map(({ i, strona }) => ({ m: mecze[i], strona }))
    .filter(({ m }) => (m.start_utc ?? `${m.data}T00:00:00Z`) < przed);
}

/** Mecz historyczny w perspektywie: g = strona `strona` z meczu oferty (`naszaStrona`). */
export function obroc(m, stronaDruzyny, naszaStrona) {
  if (stronaDruzyny === naszaStrona) return m;
  const o = { ...m };
  for (const [k, v] of Object.entries(m)) if (Array.isArray(v) && v.length === 2 && k !== 'kursy') o[k] = [v[1], v[0]];
  return o;
}
