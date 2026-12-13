#!/usr/bin/env node
// Przygotowanie danych strony z plików gałęzi `dane` (kontrakt: docs/kontrakty/typy.md).
// Niczego nie liczy z historii: formę, H2H, średnie i pokrycia daje Etap 3. Skrypt tylko
// odchudza i dzieli pliki pod telefon i składa je w web/public/dane/:
//   indeks.json         mecze, ligi, rynki, ranking typów (najlepsze na mecz), świeżość
//   mecz/<sb_id>.json   wszystkie typy meczu + szczegóły z Etapu 3 (forma, H2H, statystyki, symulator)
//   swiezosc.json       dla bramki (format z planu Etapu 6)
// Zapas: gdy brak typy.json, pewność = kurs Superbetu bez marży (zrodlo_typow: "rynek").
//
// Użycie: node scripts/przygotuj-dane.mjs --wejscie <katalog z oferta.json> --wyjscie public/dane
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { bezMarzy, kluczGrupy, pelnaGrupa } from './lib/zdarzenia.mjs';
// Wejście algorytmu kuponów (Etap 5). Plik .ts: uruchamiaj z `node --experimental-strip-types` (npm run dane robi to sam).
import { wejscieZTypow } from '../../kupony/kupony.ts';

const KURS_MIN = 1.15;
const KURS_MAX = 15;
const NA_MECZ = 40;
export const KOLUMNY_DOMYSLNE = ['rynek', 'wybor', 'linia', 'kurs', 'combinable', 'pewnosc', 'uczciwy', 'value', 'value_12', 'p_model', 'p_rynek', 'zwrot', 'flagi', 'pokrycia', 'etykieta', 'opis'];

const czytajJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const r4 = (x) => (x == null ? null : Math.round(x * 10000) / 10000);
/**
 * Nazwa bukmachera nie trafia do plików strony (decyzja autora 2026-12-12): źródło kursu dostaje neutralną wartość
 * „oferta”, a w pozostałych tekstach (np. treść błędów pobierania) nazwa zamienia się na „bukmacher”. Kontrakt modelu
 * (typy.json) zostaje bez zmian.
 */
export const bezNazwy = (x) => (/^superbet$/i.test(x) ? 'oferta' : x.replace(/superbe(?:t|c)\p{L}*/giu, 'bukmacher'));
const zapisz = (sciezka, dane) => writeFileSync(sciezka, JSON.stringify(dane, (_k, v) => (typeof v === 'string' ? bezNazwy(v) : v)));
const bezMs = (iso) => (iso ? new Date(iso).toISOString().replace(/\.\d+Z$/, 'Z') : null);

/**
 * Wiersz typu (lista wg kolumny_typu) → obiekt strony. Nieznane kolumny pomijamy.
 * `betbuilder` = pole meczu: `combinable` wolno czytać tylko przy `true`; `null` albo brak pola = nie wiadomo.
 */
export function typZWiersza(wiersz, kolumny, betbuilder) {
  const o = Object.fromEntries(kolumny.map((k, i) => [k, wiersz[i]]));
  return {
    rynek: o.rynek,
    wybor: o.wybor,
    linia: o.linia ?? null,
    kurs: o.kurs,
    laczony: betbuilder === true && (o.combinable === 1 || o.combinable === true),
    pewnosc: o.pewnosc ?? null,
    uczciwy: o.uczciwy ?? null,
    value: o.value ?? null,
    value_12: o.value_12 ?? null,
    p_model: o.p_model ?? null,
    p_rynek: o.p_rynek ?? null,
    zwrot: o.zwrot ?? 0,
    flagi: Array.isArray(o.flagi) ? o.flagi : [],
    pokrycia: Array.isArray(o.pokrycia) && o.pokrycia.length >= 14 ? o.pokrycia : null,
    etykieta: o.etykieta ?? '',
    opis: o.opis ?? '',
    // Model pokryć (kolumny 16–21, wersja testowa): okna [traf, n] × (f5, f10, dw5, dw10, h2h, górna), średnia, kurs z pokryć
    pokrycia_okna: Array.isArray(o.pokrycia_okna) && o.pokrycia_okna.length >= 12 ? o.pokrycia_okna : null,
    srednia_pokryc: o.srednia_pokryc ?? null,
    kurs_z_pokryc: o.kurs_z_pokryc ?? null,
    pewnosc_pokrycia: o.pewnosc_pokrycia ?? null,
    value_pokrycia: o.value_pokrycia ?? null,
    value_12_pokrycia: o.value_12_pokrycia ?? null,
    kurs_porownawczy: o.kurs_porownawczy ?? null,
    zrodlo_kursu: o.zrodlo_kursu ?? null,
    // część gospodarza w oknach dw10 i górna (kontrakt od 2026-12-04): rozbicie okien na drużyny w podpowiedzi
    pokrycia_gosp: Array.isArray(o.pokrycia_gosp) && o.pokrycia_gosp.length >= 4 ? o.pokrycia_gosp : null,
  };
}

/**
 * Jedno zdarzenie = jeden typ: ten sam rynek w sensie modelu (statystyka, zakres, podmiot, typ), wybór i linia.
 * Superbet wystawia np. „Gospodarz – liczba goli” 0,5 i „Gospodarz strzeli gola”; model deduplikuje to od 2026-12-04,
 * tu zabezpieczenie dla danych ze starszego modelu. Zostaje lepszy kurs (przy równym pierwszy), kolejność bez zmian.
 */
export function bezDubli(typy, rynki) {
  const najlepszy = new Map();
  typy.forEach((x, i) => {
    const r = rynki[x.rynek];
    if (!r) return;
    const k = [r.stat, r.zakres, r.podmiot, r.typ, x.wybor, x.linia ?? ''].join('|');
    const j = najlepszy.get(k);
    if (j == null || x.kurs > typy[j].kurs) najlepszy.set(k, i);
  });
  const zostaja = new Set(najlepszy.values());
  return typy.filter((x, i) => zostaja.has(i) || !rynki[x.rynek]);
}

/** Zapas bez modelu: typy z oferty z pewnością = kurs bez marży, w formacie kontraktu. */
export function typyZOferty(oferta) {
  return {
    format: 1,
    wygenerowano: oferta.wygenerowano,
    oferta_z: oferta.wygenerowano,
    rynek_z: null,
    model: null,
    ligi: {},
    rynki: oferta.rynki,
    kolumny_typu: KOLUMNY_DOMYSLNE,
    symulator: null,
    mecze: oferta.mecze.map((m) => {
      const grupy = new Map();
      m.kursy.forEach(([r, w, l, k], i) => {
        const ryn = oferta.rynki[r];
        if (!ryn || !(k > 1)) return;
        const kl = kluczGrupy(r, ryn, w, l);
        if (!grupy.has(kl)) grupy.set(kl, { ryn, idx: [] });
        grupy.get(kl).idx.push(i);
      });
      const pew = new Map();
      for (const { ryn, idx } of grupy.values()) {
        const ile = pelnaGrupa(ryn);
        const k = idx.map((i) => m.kursy[i][3]);
        if (ile > 0 && idx.length !== ile) continue;
        if (ile === 0 && k.reduce((a, x) => a + 1 / x, 0) < 1) continue;
        const mnoz = ryn.typ === 'podwojna' ? 2 : 1;
        bezMarzy(k).forEach((p, j) => pew.set(idx[j], Math.min(0.999, p * mnoz)));
      }
      return {
        id: m.sb_id,
        liga: m.liga,
        start_utc: m.start_utc,
        gospodarz: m.gospodarz,
        gosc: m.gosc,
        betbuilder: m.betbuilder ?? null,
        dane: { statystyki: 'brak', rynek: false, mecze_g: 0, mecze_a: 0, uwagi: [] },
        oczekiwane: {},
        symulator: null,
        typy: m.kursy.map(([r, w, l, k, c], i) => {
          const p = pew.has(i) ? r4(pew.get(i)) : null;
          return [r, w, l, k, c, p, p ? r4(1 / p) : null, p ? r4(p * k - 1) : null, p ? r4(p * k * 0.88 - 1) : null, null, null, 0, p ? ['bez_modelu'] : ['brak_statystyk'], null, '', ''];
        }),
      };
    }),
  };
}

export function przygotuj({ wejscie, wyjscie, teraz = new Date() }) {
  const typyPlik = czytajJson(join(wejscie, 'typy.json'));
  const oferta = typyPlik ? null : czytajJson(join(wejscie, 'oferta.json'));
  if (!typyPlik && !oferta) throw new Error(`brak typy.json i oferta.json w ${wejscie}`);
  const t = typyPlik ?? typyZOferty(oferta);
  const przebieg = czytajJson(join(wejscie, 'przebieg.json')) ?? {};
  const migawka = typyPlik ? null : czytajJson(join(wejscie, 'migawka-kursow.json'));
  const kolumny = t.kolumny_typu ?? KOLUMNY_DOMYSLNE;

  rmSync(join(wyjscie, 'mecz'), { recursive: true, force: true });
  mkdirSync(join(wyjscie, 'mecz'), { recursive: true });

  const indeksMecze = [];
  const indeksTypy = [];
  let szczegolow = 0;
  for (const m of t.mecze) {
    const id = String(m.id);
    const typy = bezDubli(m.typy.map((w) => typZWiersza(w, kolumny, m.betbuilder)), t.rynki);
    const ryn = (x) => t.rynki[x.rynek];
    const k1x2 = (w) => typy.find((x) => ryn(x)?.typ === '1x2' && ryn(x)?.zakres === 'mecz' && ryn(x)?.stat === 'gole' && x.wybor === w) ?? null;
    // Ranking: najlepsze na mecz według każdego modelu (statystyczny i Model pokryć), bez powtórzeń.
    const najlepsze = (pole) => typy
      .filter((x) => x[pole] != null && x.kurs >= KURS_MIN && x.kurs <= KURS_MAX)
      .sort((a, b) => b[pole] - a[pole])
      .slice(0, NA_MECZ);
    const ranking = [...new Set([...najlepsze('pewnosc'), ...najlepsze('pewnosc_pokrycia')])];
    const naglowek = {
      id,
      liga: m.liga,
      start_utc: m.start_utc,
      gospodarz: m.gospodarz,
      gosc: m.gosc,
      kursy_1x2: ['1', 'X', '2'].map((w) => k1x2(w)?.kurs ?? null),
      pewnosci_1x2: ['1', 'X', '2'].map((w) => k1x2(w)?.pewnosc ?? null),
      betbuilder: m.betbuilder ?? null,
      laczony_1x2: ['1', 'X', '2'].map((w) => k1x2(w)?.laczony ?? false),
      dane: m.dane ?? null,
      oczekiwane: m.oczekiwane ?? {},
      druzyny: m.druzyny ?? null,
    };
    indeksMecze.push({ ...naglowek, typow: ranking.length });
    for (const x of ranking) indeksTypy.push({ mecz: id, ...x });

    const sz = czytajJson(join(wejscie, 'mecze', `${id}.json`));
    if (sz) szczegolow += 1;
    zapisz(
      join(wyjscie, 'mecz', `${id}.json`),
      {
        format: 1,
        mecz: naglowek,
        typy,
        rynki: Object.fromEntries([...new Set(typy.map((x) => x.rynek))].map((r) => [r, t.rynki[r]])),
        symulator: m.symulator ?? null,
        szczegoly: sz ? { historia: sz.historia ?? null, forma: sz.forma ?? null, h2h: sz.h2h ?? [], statystyki: sz.statystyki ?? {} } : null,
      },
    );
  }
  indeksMecze.sort((a, b) => a.start_utc.localeCompare(b.start_utc));

  const daneUtc = bezMs(przebieg.czas_utc) ?? bezMs(t.oferta_z) ?? bezMs(t.wygenerowano);
  const migawkaDzien = t.rynek_z?.data ?? migawka?.data ?? null;
  const indeks = {
    format: 1,
    wygenerowano: bezMs(teraz.toISOString()),
    dane_utc: daneUtc,
    migawka_dzien: migawkaDzien,
    zrodlo_typow: typyPlik?.model ? 'model' : 'rynek',
    model: t.model ? { wersja: t.model.wersja ?? null } : null,
    ligi: t.ligi ?? {},
    rynki: t.rynki,
    symulator: t.symulator ?? null,
    mecze: indeksMecze,
    typy: indeksTypy,
    bledy: [przebieg.superbet, przebieg.fd, przebieg.apif, przebieg.oddspapi].flatMap((z) => z?.bledy ?? []).map(String),
  };
  zapisz(join(wyjscie, 'indeks.json'), indeks);

  // Kupony (Etap 5): tylko zdarzenia, które mogą wejść do kuponu, i parametry symulatora betbuildera.
  // Bez modelu (zapas z kursów bez marży) kuponów nie składamy: pewność = kurs rynku, value zawsze ujemne.
  const kupony = typyPlik?.model ? wejscieZTypow(typyPlik) : { format: 1, wygenerowano: t.wygenerowano ?? null, rynki: {}, symulator: null, mecze: [], zdarzenia: [] };
  zapisz(join(wyjscie, 'kupony.json'), { ...kupony, ligi: t.ligi ?? {}, korekta: czytajJson(new URL('../../kupony/korekta.json', import.meta.url).pathname), dane_utc: daneUtc, zrodlo_typow: indeks.zrodlo_typow });

  const za24 = teraz.getTime() + 24 * 3_600_000;
  zapisz(
    join(wyjscie, 'swiezosc.json'),
    {
      format: 1,
      dane_utc: daneUtc,
      migawka_dzien: migawkaDzien,
      mecze: indeksMecze
        .filter((m) => Date.parse(m.start_utc) > teraz.getTime() && Date.parse(m.start_utc) <= za24)
        .map((m) => ({ id: m.id, nazwa: `${m.gospodarz} – ${m.gosc}`, start_utc: m.start_utc, sklady: false })),
    },
  );
  return { mecze: indeksMecze.length, typy: indeksTypy.length, szczegolow, zrodlo: indeks.zrodlo_typow, kupony: kupony.zdarzenia.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      wejscie: { type: 'string', default: '../_dane/data/wyjscie' },
      wyjscie: { type: 'string', default: 'public/dane' },
    },
  });
  const w = resolve(values.wyjscie);
  mkdirSync(w, { recursive: true });
  const x = przygotuj({ wejscie: resolve(values.wejscie), wyjscie: w });
  console.log(`Gotowe: ${x.mecze} meczów, ${x.typy} typów w rankingu, szczegóły ${x.szczegolow} meczów, typy: ${x.zrodlo === 'model' ? 'model (Etap 3)' : 'kurs bez marży (zapas)'}, do kuponów: ${x.kupony} zdarzeń.`);
}
