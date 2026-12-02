import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Strona leży pod https://matekrys.github.io/beatbuka/, stąd base.
export default defineConfig({
  // Wersja testowa buduje się pod /beatbuka/test/ (VITE_BASE ustawia workflow Strona).
  base: process.env.VITE_BASE ?? '/beatbuka/',
  plugins: [preact()],
  build: { target: 'es2020', sourcemap: false },
  // Algorytm kuponów i symulator leżą poza web/ (wspólne z Node: kupony/, symulator/).
  server: { fs: { allow: ['..'] } },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
} as never);
