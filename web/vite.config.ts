import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Strona leży pod https://matekrys.github.io/beatbuka/, stąd base.
export default defineConfig({
  base: '/beatbuka/',
  plugins: [preact()],
  build: { target: 'es2020', sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
} as never);
