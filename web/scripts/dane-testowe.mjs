#!/usr/bin/env node
// Wybór danych dla wersji testowej (/test/): wyjście testowe modelu z gałęzi `dane`
// (data/wyjscie-test/ + galaz.json), gdy pasuje do budowanej gałęzi i jej commita; inaczej zwykłe data/wyjscie/.
// Brakujące pliki wyjścia testowego uzupełniamy z data/wyjscie/. Opis: docs/wersje-testowe.md.
//
// Użycie: node scripts/dane-testowe.mjs --dane <katalog data na gałęzi dane> --galaz test/xyz --commit <sha> --wyjscie <katalog>
// Wypisuje „testowe” albo „glowne”.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export function wybierzDane({ dane, galaz, commit }) {
  const test = join(dane, 'wyjscie-test');
  const plik = join(test, 'galaz.json');
  if (!existsSync(plik)) return { rodzaj: 'glowne', powod: 'brak data/wyjscie-test/galaz.json' };
  let g;
  try {
    g = JSON.parse(readFileSync(plik, 'utf8'));
  } catch {
    return { rodzaj: 'glowne', powod: 'galaz.json nieczytelny' };
  }
  if (g.galaz !== galaz) return { rodzaj: 'glowne', powod: `wyjście testowe dla ${g.galaz}, nie ${galaz}` };
  if (!commit || !g.commit || !(commit.startsWith(g.commit) || g.commit.startsWith(commit))) {
    return { rodzaj: 'glowne', powod: `wyjście testowe z commita ${g.commit}, gałąź jest na ${commit}` };
  }
  return { rodzaj: 'testowe', powod: `wyjście testowe z ${g.wygenerowano ?? '?'}` };
}

/** Składa katalog wejściowy dla przygotuj-dane.mjs. */
export function zlozDane({ dane, galaz, commit, wyjscie }) {
  const w = wybierzDane({ dane, galaz, commit });
  rmSync(wyjscie, { recursive: true, force: true });
  mkdirSync(wyjscie, { recursive: true });
  cpSync(join(dane, 'wyjscie'), wyjscie, { recursive: true });
  if (w.rodzaj === 'testowe') {
    for (const f of readdirSync(join(dane, 'wyjscie-test'))) {
      if (f === 'mecze') rmSync(join(wyjscie, 'mecze'), { recursive: true, force: true });
      cpSync(join(dane, 'wyjscie-test', f), join(wyjscie, f), { recursive: true });
    }
  }
  return w;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { dane: { type: 'string' }, galaz: { type: 'string' }, commit: { type: 'string' }, wyjscie: { type: 'string' } } });
  const w = zlozDane({ dane: resolve(values.dane), galaz: values.galaz, commit: values.commit, wyjscie: resolve(values.wyjscie) });
  console.error(`Dane wersji testowej: ${w.rodzaj} (${w.powod}).`);
  console.log(w.rodzaj);
}
