import basicSsl from '@vitejs/plugin-basic-ssl';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { letterFile } from './plugin/letter-file';
import { letters } from './plugin/letters';

// `npm run try` (worker/scripts/try.mjs) only: the finished site over https, with the link service behind /link-api.
const tryOut = {
  plugins: [basicSsl()],
  preview: {
    proxy: {
      '/link-api': {
        target: 'http://127.0.0.1:8787',
        rewrite: (path: string) => path.replace(/^\/link-api/, ''),
        // The page and the service share one address here, so there is no other site to check for.
        configure: (proxy: { on(e: 'proxyReq', fn: (req: { removeHeader(name: string): void }) => void): void }) =>
          proxy.on('proxyReq', (req) => req.removeHeader('origin')),
      },
    },
  },
};

// Relative base: the built site works in any folder of any static host
// (GitHub Pages project sites, Netlify, Vercel, a plain web server …).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [letters(), letterFile(), ...(mode === 'try' ? tryOut.plugins : [])],
  server: { host: true },
  preview: mode === 'try' ? tryOut.preview : {},
  build: {
    // The try-out never overwrites a build that's meant for uploading.
    outDir: mode === 'try' ? 'dist-try' : 'dist',
    // Small pictures stay files, so the letter page doesn't carry the design list along.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        write: resolve(import.meta.dirname, 'write/index.html'),
        letter: resolve(import.meta.dirname, 'letter/index.html'),
        privacy: resolve(import.meta.dirname, 'privacy/index.html'),
      },
    },
  },
  // worker/ has its own tests and packages (npm run test:worker).
  test: { include: ['tests/**/*.test.ts'] },
}));
