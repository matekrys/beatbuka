#!/usr/bin/env node
// Zrzuty kluczowych ekranów (390 px i 1440 px) z Playwrighta.
// Użycie: npm run build && node scripts/zrzuty.mjs [--wyjscie ../docs/zrzuty] [--skala 2]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';

// Playwright z projektu albo globalny (w sesjach Claude jest preinstalowany).
const { chromium } = createRequire(import.meta.url)('playwright');

const { values } = parseArgs({ options: { wyjscie: { type: 'string', default: '../docs/zrzuty' }, skala: { type: 'string', default: '2' }, tylko: { type: 'string' } } });
const WY = resolve(values.wyjscie);
mkdirSync(WY, { recursive: true });
const PORT = 4179;
const BAZA = `http://127.0.0.1:${PORT}/beatbuka/`;

const serwer = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'pipe', detached: true });
await new Promise((ok) => serwer.stdout.on('data', (d) => String(d).includes('Local') && ok()));

const ZALOGOWANY = JSON.stringify({ sesja: { ksywka: 'Autor', rola: 'admin', metoda: 'google' }, odswiezenia: [] });
const przeglad = await chromium.launch();

async function ekran(nazwa, hash, { szer, wys, zalogowany = false, pelny = false, akcja } = {}) {
  if (values.tylko && !nazwa.includes(values.tylko)) return;
  const ctx = await przeglad.newContext({ viewport: { width: szer, height: wys }, deviceScaleFactor: Number(values.skala), colorScheme: 'dark', locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  if (zalogowany) await ctx.addInitScript((s) => localStorage.setItem('bb.atrapa', s), ZALOGOWANY);
  const s = await ctx.newPage();
  await s.goto(`${BAZA}${hash}`);
  await s.waitForLoadState('networkidle');
  // kupony liczą się kilka sekund (Web Worker): czekamy na przycisk „Zapisz”, nie na sztywny czas
  if (hash.includes('kupony')) await s.getByRole('button', { name: 'Zapisz', exact: true }).first().waitFor({ timeout: 60_000 });
  await s.waitForTimeout(600);
  if (akcja) await akcja(s);
  await s.evaluate(() => document.fonts.ready);
  await s.screenshot({ path: join(WY, `${nazwa}.png`), fullPage: pelny });
  await ctx.close();
  console.log(`✓ ${nazwa}`);
}

// pierwszy mecz z ligi (pełna historia) do zrzutów meczu
const meczId = process.env.MECZ ?? '14828560';
const TEL = { szer: 390, wys: 844 };
const PC = { szer: 1440, wys: 900 };

await ekran('mecze-390', '#/', { ...TEL });
await ekran('mecze-1440', '#/', { ...PC });
await ekran('typy-390', '#/pokrycia', { ...TEL, pelny: false });
await ekran('typy-1440', '#/pokrycia', { ...PC });
await ekran('mecz-typy-390', `#/mecz/${meczId}`, { ...TEL, pelny: true });
await ekran('mecz-typy-1440', `#/mecz/${meczId}`, { ...PC });
await ekran('mecz-forma-390', `#/mecz/${meczId}/forma`, { ...TEL, pelny: true });
await ekran('mecz-forma-1440', `#/mecz/${meczId}/forma`, { ...PC, pelny: true });
await ekran('mecz-statystyki-390', `#/mecz/${meczId}/statystyki`, { ...TEL, pelny: true });
await ekran('mecz-statystyki-1440', `#/mecz/${meczId}/statystyki`, { ...PC, pelny: true });
await ekran('mecz-h2h-1440', `#/mecz/${meczId}/h2h`, { ...PC });
await ekran('odswiez-390', '#/', { ...TEL, zalogowany: true, akcja: (s) => s.getByRole('button', { name: /Odśwież dane/ }).first().click().then(() => s.waitForTimeout(400)) });
await ekran('odswiez-1440', '#/', { ...PC, zalogowany: true, akcja: (s) => s.getByRole('button', { name: /Odśwież dane/ }).first().click().then(() => s.waitForTimeout(400)) });
await ekran('logowanie-390', '#/', { ...TEL, akcja: async (s) => { await s.getByRole('button', { name: 'Konto', exact: true }).click(); await s.getByRole('button', { name: 'Zaloguj się' }).click(); await s.waitForTimeout(400); } });
await ekran('kupony-390', '#/kupony', { ...TEL, pelny: true });
await ekran('kupony-1440', '#/kupony', { ...PC, pelny: true });
const zapis = (s) => s.getByRole('button', { name: 'Zapisz', exact: true }).first().click().then(() => s.waitForTimeout(500));
await ekran('kupony-zapis-390', '#/kupony', { ...TEL, zalogowany: true, akcja: zapis });
await ekran('kupony-zapis-1440', '#/kupony', { ...PC, zalogowany: true, akcja: zapis });
await ekran('historia-390', '#/historia', { ...TEL, zalogowany: true, pelny: true });
await ekran('historia-1440', '#/historia', { ...PC, zalogowany: true, pelny: true });
await ekran('admin-1440', '#/admin/api', { ...PC, zalogowany: true });
await ekran('admin-osoby-390', '#/admin/osoby', { ...TEL, zalogowany: true });
await ekran('pusty-filtr-390', '#/pokrycia', { ...TEL, akcja: async (s) => { await s.getByRole('button', { name: /Tylko z value/ }).click(); await s.locator('#minp').selectOption('0.9'); await s.waitForTimeout(300); } });

await przeglad.close();
process.kill(-serwer.pid, 'SIGTERM');
process.exit(0);
