import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Identyfikator buildu: wersja.json (sprawdzanie nowej wersji, src/wersja.ts) i ?v= w adresach danych (src/dane.ts).
const WERSJA = process.env.VITE_WERSJA_BUDOWY || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Strona leży pod https://matekrys.github.io/beatbuka/, stąd base.
export default defineConfig({
  // Wersja testowa buduje się pod /beatbuka/test/ (VITE_BASE ustawia workflow Strona).
  base: process.env.VITE_BASE ?? '/beatbuka/',
  plugins: [
    preact(),
    {
      name: 'wersja-budowy',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'wersja.json', source: JSON.stringify({ wersja: WERSJA }) });
      },
    },
  ],
  define: { __WERSJA_BUDOWY__: JSON.stringify(WERSJA) },
  build: { target: 'es2020', sourcemap: false },
  // Algorytm kuponów i symulator leżą poza web/ (wspólne z Node: kupony/, symulator/).
  server: { fs: { allow: ['..'] } },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
} as never);
