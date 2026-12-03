#!/usr/bin/env node
// Kontrola ekranu Kupony w prawdziwej przeglądarce (Playwright) na zbudowanej stronie i prawdziwych danych:
// każdy model × przedział × rodzaj kuponu musi skończyć się wynikiem, „brakiem kuponu” albo błędem w limicie czasu,
// nigdy wiecznym wczytywaniem (błąd z /test/ 2026-12-03). Do tego zepsute filtry w pamięci przeglądarki
// i brak pliku Web Workera (stara wersja strony z pamięci podręcznej).
//
// Użycie: npm run build && node scripts/sprawdz-kupony.mjs [--base /beatbuka/] [--limit 30000]
// (dane: web/public/dane z przygotuj-dane.mjs; wersja testowa: VITE_BASE=/beatbuka/test/ VITE_WERSJA_TESTOWA=1 npm run build, --base /beatbuka/test/)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';

const { chromium } = createRequire(import.meta.url)('playwright');
const { values } = parseArgs({ options: { base: { type: 'string', default: '/beatbuka/' }, limit: { type: 'string', default: '30000' } } });
const PORT = 4181;
const URL_ = `http://127.0.0.1:${PORT}${values.base}#/kupony`;
const LIMIT = Number(values.limit);
const TEST = values.base.includes('/test/');
const P = TEST ? 'bb.test.' : 'bb.';

const serwer = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--base', values.base], { stdio: 'pipe', detached: true });
await new Promise((ok) => serwer.stdout.on('data', (d) => String(d).includes('Local') && ok()));

const przegladarka = await chromium.launch();
let bledy = 0;

/** Czeka, aż ekran skończy liczyć: brak szkieletów i jest wynik, pusty stan albo błąd. */
async function stanEkranu(s) {
  const t0 = Date.now();
  while (Date.now() - t0 < LIMIT) {
    const [szkielety, wynik, pusty, blad] = await Promise.all(['.szkielet', '.kupon-liczby', '.stan[role=status]', '.stan.blad'].map((q) => s.locator(q).count()));
    if (!szkielety && (wynik || pusty || blad)) return { stan: wynik ? 'kupony' : blad ? 'błąd' : 'pusty', ms: Date.now() - t0 };
    await s.waitForTimeout(100);
  }
  return { stan: 'WCZYTYWANIE BEZ KOŃCA', ms: Date.now() - t0 };
}

async function przypadek(nazwa, { model = 'stat', filtry = {}, bezWorkera = false, oczekiwane = ['kupony', 'pusty'] }) {
  const ctx = await przegladarka.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(([p, m, f]) => {
    localStorage.setItem(`${p}kupony.model`, m);
    if (f) localStorage.setItem(`${p}kupony.v3`, f);
  }, [P, model, JSON.stringify(filtry)]);
  if (bezWorkera) await ctx.route(/worker-.*\.js/, (r) => r.fulfill({ status: 404, body: 'Not Found', contentType: 'text/html' }));
  const s = await ctx.newPage();
  const bledyStrony = [];
  s.on('pageerror', (e) => bledyStrony.push(e.message));
  await s.goto(URL_);
  const w = await stanEkranu(s);
  const ok = oczekiwane.includes(w.stan) && !bledyStrony.length;
  if (!ok) bledy++;
  console.log(`${ok ? '✓' : '✗'} ${nazwa}: ${w.stan} (${w.ms} ms)${bledyStrony.length ? ` błędy strony: ${bledyStrony.join(' | ')}` : ''}`);
  await ctx.close();
}

for (const model of ['stat', 'pokrycia'])
  for (const przedzial of ['2.5-3.5', '3.5-5', '5-10', '100+'])
    for (const rodzaj of ['dowolny', 'tylko', 'bez']) await przypadek(`${model} ${przedzial} ${rodzaj}`, { model, filtry: { przedzial, rodzaj } });

for (const filtry of [{ minKurs: null }, { minKurs: '1,10' }, { przedzial: '1.5-2.5' }, { okno: 'tydzien', grupy: ['zle'] }, { przedzial: 'wlasny', wlasnyOd: 0.5 }])
  await przypadek(`zapisany filtr ${JSON.stringify(filtry)}`, { filtry, oczekiwane: ['kupony', 'pusty'] });
await przypadek('brak pliku Web Workera', { bezWorkera: true, oczekiwane: ['błąd'] });

await przegladarka.close();
process.kill(-serwer.pid);
console.log(bledy ? `Błędy: ${bledy}` : 'Wszystkie przypadki zakończone.');
process.exit(bledy ? 1 : 0);
