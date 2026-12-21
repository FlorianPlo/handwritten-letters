import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { resolve } from 'node:path';

// Everything lives under /danke/ (plus /l/<code>) so it can sit next to the
// main site on the same domain without path clashes.
export default defineConfig({
  plugins: [cloudflare()],
  server: { host: true },
  environments: {
    client: {
      build: {
        assetsDir: 'danke/assets',
        rollupOptions: {
          input: {
            write: resolve(import.meta.dirname, 'danke/write/index.html'),
            letter: resolve(import.meta.dirname, 'danke/letter/index.html'),
          },
        },
      },
    },
  },
});
