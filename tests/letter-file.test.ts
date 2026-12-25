import { describe, expect, it } from 'vitest';
import { cleanPassword, newPassword } from '../src/codes';
import { letterFile } from '../plugin/letter-file';

describe('a letter saved as one file', () => {
  it('brings its whole program along, and nothing in it goes to the network', async () => {
    const load = letterFile().load as (this: unknown, id: string) => Promise<string>;
    const code = await load.call({ addWatchFile() {}, error: (m: string) => { throw new Error(m); } }, '\0virtual:letter-file');
    const [js, css] = [...code.matchAll(/^export const \w+ = (".*");$/gm)].map((m) => JSON.parse(m[1]) as string);
    expect(js.length).toBeGreaterThan(10_000);
    expect(css).toContain('.flipper');
    expect(js).not.toMatch(/\bfetch\(|XMLHttpRequest|import\(|\.webp"/);
    expect(css).not.toMatch(/@import|url\((?!["']?(data:|#))/);
    expect(js.match(/https?:\/\/[^"'`\s]+/g)?.filter((u) => !u.startsWith('http://www.w3.org/')) ?? []).toEqual([]);
  }, 30_000);

  it('has a long password that can be typed carelessly', () => {
    const p = newPassword();
    expect(p).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
    expect(cleanPassword(` ${p.toUpperCase().replace(/-/g, ' ')} `)).toBe(cleanPassword(p));
    expect(new Set(Array.from({ length: 200 }, newPassword)).size).toBe(200);
  });
});
