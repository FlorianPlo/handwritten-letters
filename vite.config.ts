import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { letters } from './plugin/letters';

// Relative base: the built site works in any folder of any static host
// (GitHub Pages project sites, Netlify, Vercel, a plain web server …).
export default defineConfig({
  base: './',
  plugins: [letters()],
  server: { host: true },
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        write: resolve(import.meta.dirname, 'write/index.html'),
        letter: resolve(import.meta.dirname, 'letter/index.html'),
      },
    },
  },
});
