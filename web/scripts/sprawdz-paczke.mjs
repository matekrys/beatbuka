#!/usr/bin/env node
// Pilnuje zbudowanej strony: w web/dist nie ma nazwy bukmachera, z którego są kursy (decyzja autora 2026-12-12).
// Odpala się na końcu `npm run build` i przerywa budowanie, gdy nazwa wróci (kod, index.html albo pliki danych).
// Jedyny wyjątek: pole filtra `superbets` w algorytmie kupony/ (nazwa w kodzie, niewidoczna na ekranie).
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Także odmiana: „w Superbecie”. */
const NAZWA = /superbe[tc]/gi;
const POLE_KODU = /\.superbets\b|\bsuperbets:/g;

/** Fragmenty tekstu z nazwą bukmachera (pusta lista = czysto). Pole `superbets` dopuszczone tylko w plikach .js. */
export function nazwaWTekscie(tekst, plik = '') {
  const t = plik.endsWith('.js') ? tekst.replace(POLE_KODU, '') : tekst;
  return [...t.matchAll(NAZWA)].map((m) => t.slice(Math.max(0, m.index - 30), m.index + 30));
}

export function sprawdzKatalog(kat) {
  const zle = [];
  for (const e of readdirSync(kat, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const p = join(e.parentPath ?? e.path, e.name);
    const trafienia = [...nazwaWTekscie(e.name), ...nazwaWTekscie(readFileSync(p, 'latin1'), e.name)];
    if (trafienia.length) zle.push({ plik: relative(kat, p), ile: trafienia.length, przyklad: trafienia[0] });
  }
  return zle;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const kat = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
  const zle = sprawdzKatalog(kat);
  if (zle.length) {
    console.error(`Nazwa bukmachera w zbudowanej stronie (${zle.length} plików):`);
    for (const z of zle.slice(0, 10)) console.error(`  ${z.plik}: ${z.ile}×, np. „${z.przyklad}”`);
    process.exit(1);
  }
  console.log('Paczka bez nazwy bukmachera.');
}
