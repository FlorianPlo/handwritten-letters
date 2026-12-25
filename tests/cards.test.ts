import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { ART, artUrl } from '../src/cards';
import { S } from '../src/strings';

describe('card pictures', () => {
  it('have a name, a credit, and every file with its small version', async () => {
    const credits = await readFile('CREDITS.md', 'utf8');
    const used = new Set<string>();
    for (const a of ART) {
      expect(S.presets[a.id], a.id).toBeTruthy();
      expect(S.presetGroups[a.group], a.group).toBeTruthy();
      expect(credits).toContain(`| \`${a.id}\` |`);
      const formats = (['portrait', 'landscape'] as const).filter((f) => artUrl(a.id, f));
      expect(formats.length, a.id).toBeGreaterThan(0);
      for (const f of formats) {
        expect(artUrl(a.id, f, true), `${a.id} ${f}`).toBeTruthy();
        used.add(`${a.id}-${f}.webp`).add(`${a.id}-${f}-thumb.webp`);
      }
    }
    expect((await readdir('src/cards')).filter((n) => n.endsWith('.webp')).sort()).toEqual([...used].sort());
  });
  it('offer at least 8 portrait and 5 landscape fronts', () => {
    expect(ART.filter((a) => artUrl(a.id, 'portrait')).length).toBeGreaterThanOrEqual(8);
    expect(ART.filter((a) => artUrl(a.id, 'landscape')).length).toBeGreaterThanOrEqual(5);
  });
});
