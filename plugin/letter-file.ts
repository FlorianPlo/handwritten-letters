/**
 * `virtual:letter-file`: the letter page as one script and one style sheet, for letters saved as a single
 * HTML file (src/write/letter-file.ts puts the letter in). Built on its own, because that file can't load anything.
 */
import { resolve } from 'node:path';
import { build, type Plugin } from 'vite';

const ID = 'virtual:letter-file';

export function letterFile(): Plugin {
  const root = resolve(import.meta.dirname, '..');
  return {
    name: 'letter-file',
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    async load(id) {
      if (id !== `\0${ID}`) return;
      const result = await build({
        root,
        configFile: false,
        logLevel: 'warn',
        // Not the design list with all its pictures: the file carries only its own.
        plugins: [{ name: 'own-picture', enforce: 'pre', resolveId: (s) => (s === './card-files' ? resolve(root, 'src/letter/card-files.ts') : undefined) }],
        build: {
          write: false,
          target: 'es2022',
          cssCodeSplit: false,
          assetsInlineLimit: Number.MAX_SAFE_INTEGER,
          rollupOptions: { input: resolve(root, 'src/letter/file.ts'), output: { format: 'iife' } },
        },
      });
      const { output } = (Array.isArray(result) ? result[0] : result) as { output: ({ type: 'chunk'; code: string; moduleIds: string[] } | { type: 'asset'; fileName: string; source: string | Uint8Array })[] };
      let js = '';
      let css = '';
      for (const o of output) {
        if (o.type === 'chunk') {
          js += o.code;
          for (const m of o.moduleIds) if (m.startsWith(root)) this.addWatchFile(m.split('?')[0]);
        } else if (o.fileName.endsWith('.css')) css += typeof o.source === 'string' ? o.source : new TextDecoder().decode(o.source);
        else this.error(`${o.fileName} would be missing from a letter saved as a file`);
      }
      return `export const js = ${JSON.stringify(js)};\nexport const css = ${JSON.stringify(css)};`;
    },
  };
}
