import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newPin, PIN_RE } from '../src/codes';
import { fileNameFor, pinProof, unseal } from '../src/crypto';
import { allShares, deleteLink, deleteOnline, importShares, isLive, LinkError, linksNeedHttps, linksOn, MAX_LINK_BYTES, publish, sendReport, shareFor, unpublish } from '../src/share';
import { linkApi } from '../src/store';
import type { Letter } from '../src/types';

const CODE = 'test-k3m9x2p7q4w8z5n6';
const YEAR = 365 * 86400e3;
const letter = (over: Partial<Letter> = {}): Letter => ({
  v: 2, id: CODE, name: 'Test', slug: 'test', w: 1000, photo: null, createdAt: '2026-01-01', updatedAt: '2026-01-01',
  front: { h: 1414, items: [] }, back: { h: 1414, items: [] }, ...over,
});

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}
let sent: Sent[];
let answer: () => Response | Promise<Response>;
const persist = vi.fn(async () => true);
const json = (status: number, body: unknown, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const ok = () => json(200, { expiresAt: new Date(Date.now() + YEAR).toISOString() });
const problem = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof LinkError ? e : Promise.reject(e)));

beforeEach(() => {
  sent = [];
  answer = ok;
  persist.mockClear();
  vi.unstubAllGlobals();
  vi.stubEnv('VITE_LINK_API', 'https://links.example');
  const kept = new Map<string, string>([['hl-shares', '[]']]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  vi.stubGlobal('location', new URL('https://letters.example/site/write/'));
  vi.stubGlobal('navigator', { onLine: true, storage: { persist } });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, method: init.method!, headers: init.headers as Record<string, string>, body: String(init.body ?? '') });
    return answer();
  });
});

describe('private links', () => {
  it('are off without an address, and on http', () => {
    expect(linksOn()).toBe(true);
    vi.stubGlobal('crypto', { getRandomValues: () => {} });
    expect(linksOn()).toBe(false);
    expect(linksNeedHttps()).toBe(true);
    vi.stubEnv('VITE_LINK_API', '');
    expect(linksOn()).toBe(false);
    expect(linksNeedHttps()).toBe(false);
  });
  it('take a full address or a path on this site', () => {
    vi.stubEnv('VITE_LINK_API', 'https://links.example/');
    expect(linkApi()).toBe('https://links.example');
    vi.stubEnv('VITE_LINK_API', '/link-api');
    expect(linkApi()).toBe('https://letters.example/link-api');
  });

  it('upload only the encrypted file', async () => {
    const share = await publish(letter());
    const [put] = sent;
    expect(put).toMatchObject({ method: 'PUT', url: `https://links.example/letters/${await fileNameFor(CODE)}` });
    expect(put.headers['X-Delete-Token']).toBe(share.token);
    expect(share.token.length).toBeGreaterThanOrEqual(43);
    expect(JSON.stringify(put)).not.toContain(CODE);
    expect(put.body).not.toContain(share.token);
    const opened = await unseal<Letter>(JSON.parse(put.body), CODE);
    expect(opened).toEqual(letter());
    expect(JSON.stringify(opened)).not.toContain(share.token);
    expect(shareFor(CODE)).toEqual(share);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('stay the same after an update', async () => {
    const a = await publish(letter());
    const b = await publish(letter({ updatedAt: '2026-02-01' }));
    expect(sent[1].url).toBe(sent[0].url);
    expect(b.token).toBe(a.token);
    expect(shareFor(CODE)?.version).toBe('2026-02-01');
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('use the same token again when the first answer got lost', async () => {
    answer = () => Promise.reject(new TypeError('network'));
    expect((await problem(publish(letter())))?.kind).toBe('service');
    expect(shareFor(CODE)).toBeNull();
    expect(allShares()).toEqual([]);
    answer = ok;
    await publish(letter());
    expect(sent[1].headers['X-Delete-Token']).toBe(sent[0].headers['X-Delete-Token']);
  });

  it('with 6 digits need both, and the digits are never sent', async () => {
    const share = await publish(letter(), '048213');
    const [put] = sent;
    expect(share.pin).toBe('048213');
    expect(put.headers['X-Pin-Proof']).toBe(await pinProof(CODE, '048213'));
    expect(put.headers['X-Pin-Proof']).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(put.headers)).not.toContain('048213');
    await expect(unseal(JSON.parse(put.body), CODE)).rejects.toThrow();
    expect(await unseal(JSON.parse(put.body), `${CODE}:048213`)).toEqual(letter());
    // An update keeps them, null takes them away.
    expect((await publish(letter())).pin).toBe('048213');
    expect(await publish(letter(), null)).not.toHaveProperty('pin');
    expect(sent[2].headers).not.toHaveProperty('X-Pin-Proof');
    expect(await unseal(JSON.parse(sent[2].body), CODE)).toEqual(letter());
  });

  it('count as changed when nobody knows which digits are online', async () => {
    await publish(letter(), '111111');
    answer = () => Promise.reject(new TypeError('network'));
    await problem(publish(letter(), '222222'));
    expect(shareFor(CODE)).toMatchObject({ pin: '111111' });
    expect(shareFor(CODE)?.version).not.toBe('2026-01-01');
  });

  it('digits are random and always six', () => {
    const many = Array.from({ length: 500 }, newPin);
    expect(many.every((p) => PIN_RE.test(p))).toBe(true);
    expect(new Set(many).size).toBeGreaterThan(450);
  });

  it('say what went wrong', async () => {
    const cases: [Response, string][] = [
      [json(413, {}), 'size'], [json(429, {}, { 'Retry-After': '40' }), 'limit'], [json(403, { error: 'token' }), 'denied'],
      [json(403, { error: 'blocked' }), 'blocked'], [json(500, {}), 'service'], [json(200, {}), 'service'],
    ];
    for (const [res, kind] of cases) {
      answer = () => res;
      const err = await problem(publish(letter()));
      expect(err?.kind).toBe(kind);
      if (kind === 'limit') expect(err?.retryAfter).toBe(40);
    }
    vi.stubGlobal('navigator', { onLine: false });
    answer = () => Promise.reject(new TypeError('network'));
    expect((await problem(publish(letter())))?.kind).toBe('offline');
  });

  it('refuse a letter that is too large before uploading it', async () => {
    // Random, so that it can't be compressed.
    let photo = '';
    while (photo.length < MAX_LINK_BYTES) photo += Buffer.from(crypto.getRandomValues(new Uint8Array(65536))).toString('base64');
    expect((await problem(publish(letter({ photo }))))?.kind).toBe('size');
    expect(sent).toHaveLength(0);
  });

  it('are deleted with the token; one that is already gone counts as deleted', async () => {
    const { token } = await publish(letter());
    answer = () => json(500, {});
    expect((await problem(unpublish(CODE)))?.kind).toBe('service');
    expect(shareFor(CODE)).not.toBeNull();
    answer = () => json(404, {});
    await unpublish(CODE);
    expect(sent.at(-1)).toMatchObject({ method: 'DELETE', headers: { 'X-Delete-Token': token } });
    expect(shareFor(CODE)).toBeNull();
    await unpublish(CODE);
    expect(sent).toHaveLength(3);
  });

  it('have a delete link that can’t open anything', async () => {
    const share = await publish(letter());
    const link = await deleteLink(share);
    expect(link).toBe(`https://letters.example/site/write/#delete=${await fileNameFor(CODE)}.${share.token}`);
    expect(link).not.toContain(CODE);
    answer = () => json(200, { ok: true });
    await deleteOnline(await fileNameFor(CODE), share.token);
    expect(shareFor(CODE)).toBeNull();
  });

  it('survive a backup, without replacing newer ones or taking nonsense', async () => {
    const share = await publish(letter());
    const old = { ...share, token: 'x'.repeat(43), expiresAt: new Date(Date.now() + 1000).toISOString() };
    importShares([old, null, 'x', { id: 'a b', token: 'x' }, { ...old, id: 'other-code', token: 'short' }, { ...old, id: 'old-one', expiresAt: '2020-01-01' }]);
    importShares('nothing');
    expect(allShares()).toEqual([share]);
    importShares([{ ...old, id: 'other-code' }]);
    expect(shareFor('other-code')?.token).toBe('x'.repeat(43));
  });

  it('are known to have run out, and don’t go into a backup then', async () => {
    answer = () => json(200, { expiresAt: '2020-01-01T00:00:00.000Z' });
    await publish(letter());
    expect(shareFor(CODE)).not.toBeNull();
    expect(isLive(shareFor(CODE))).toBe(false);
    expect(allShares()).toEqual([]);
  });

  it('reports contain the link only when it is given', async () => {
    answer = () => json(200, { ok: true });
    await sendReport(CODE, { reason: 'spam' });
    expect(JSON.stringify(sent[0])).not.toContain(CODE);
    expect(sent[0].url).toBe(`https://links.example/letters/${await fileNameFor(CODE)}/report`);
  });
});
