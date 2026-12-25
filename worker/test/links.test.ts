/** The real worker in Cloudflare's local emulation, and the site's own code (src/share.ts, src/store.ts) talking to it. */
import type { R2Bucket } from '@cloudflare/workers-types';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestHarness } from 'wrangler';
import { fileNameFor, seal, unseal } from '../../src/crypto';
import * as share from '../../src/share';
import { isFromService, LetterUnreachable, loadLetter, PinNeeded } from '../../src/store';
import type { Letter } from '../../src/types';
import { person } from '../src/person';

const SITE = 'https://letters.example';
const ADMIN = 'made-up-admin-token-for-tests-only';
const MAX = 8 * 1024 * 1024;
const server = createTestHarness({
  root: new URL('..', import.meta.url).pathname,
  workers: [{ configPath: 'wrangler.jsonc', secrets: { ALLOWED_ORIGINS: SITE, ADMIN_TOKEN: ADMIN } }],
});
const realFetch = globalThis.fetch;

const CODE = 'test-k3m9x2p7q4w8z5n6';
const TOKEN = 'a'.repeat(43);
const letter = (over: Partial<Letter> = {}): Letter => ({
  v: 2, id: CODE, name: 'Test', slug: 'test', w: 1000, photo: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  front: { h: 1414, items: [] }, back: { h: 1414, items: [{ kind: 'text', x: 1, y: 1, w: 100, font: 'hand', size: 20, color: '#000000', text: 'secret words', times: [] }] },
  ...over,
});

let ip = 0;
/** Every call is a new person, unless `as` says who. */
function send(method: string, path: string, o: { body?: BodyInit; token?: string; as?: string; headers?: Record<string, string> } = {}) {
  return server.fetch(path, {
    method,
    body: o.body as never,
    headers: { 'CF-Connecting-IP': o.as ?? `10.0.${ip >> 8}.${ip++ & 255}`, ...(o.token ? { 'X-Delete-Token': o.token } : {}), ...o.headers },
    ...(o.body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as never) as unknown as Promise<Response>;
}
const bucket = async () => (await server.getWorker<{ BUCKET: R2Bucket }>().getEnv()).BUCKET;
/** A letter file of exactly this size. */
const sized = (n: number) => {
  const head = `{"v":1,"z":1,"salt":"${'A'.repeat(22)}==","iv":"${'A'.repeat(16)}","data":"`;
  return `${head}${'A'.repeat(n - head.length - 2)}"}`;
};
let hash = '';
let sealed = '';

beforeAll(async () => {
  await server.listen();
  hash = await fileNameFor(CODE);
  sealed = JSON.stringify(await seal(letter(), CODE));
});
beforeEach(async () => {
  await server.reset();
});
afterAll(() => server.close());

describe('the site and the service together', () => {
  let sent: string[] = [];
  beforeEach(() => {
    sent = [];
    const kept = new Map<string, string>();
    vi.stubEnv('VITE_LINK_API', 'https://links.example/');
    vi.stubGlobal('location', new URL(`${SITE}/letter/#${CODE}`));
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      sent.push(JSON.stringify([url, init]));
      if (url.startsWith(SITE)) return new Response('no', { status: 404 });
      return send(init.method ?? 'GET', url, { body: init.body ?? undefined, headers: { Origin: SITE, ...(init.headers as Record<string, string>) } });
    });
    return () => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      globalThis.fetch = realFetch;
    };
  });

  it('creates, opens, updates and deletes a letter, and the code never leaves the browser', async () => {
    const first = await share.publish(letter());
    expect(Date.parse(first.expiresAt) - Date.now()).toBeGreaterThan(364 * 86400e3);
    const got = await loadLetter(CODE);
    expect(got?.back.items[0]).toMatchObject({ text: 'secret words' });
    expect(isFromService(got!)).toBe(true);

    const second = await share.publish(letter({ name: 'Changed', updatedAt: '2026-02-01T00:00:00.000Z' }));
    expect(second.token).toBe(first.token);
    expect(share.shareFor(CODE)?.version).toBe('2026-02-01T00:00:00.000Z');
    expect((await loadLetter(CODE))?.name).toBe('Changed');

    await share.sendReport(CODE, { reason: 'other', message: 'hello' });
    await share.unpublish(CODE);
    expect(share.shareFor(CODE)).toBeNull();
    expect(await loadLetter(CODE)).toBeNull();

    expect(sent.length).toBeGreaterThan(8);
    for (const s of sent) {
      expect(s).not.toContain(CODE);
      expect(s).not.toContain(CODE.split('-')[1]);
      expect(s).not.toContain('secret words');
    }
    expect(sent.some((s) => s.includes(hash))).toBe(true);
  });

  it('a letter with 6 digits opens only with them, and shuts after 10 wrong tries', async () => {
    const need = (pin?: string) => loadLetter(CODE, pin).then(() => null, (e: unknown) => (e instanceof PinNeeded ? [e.why, e.left] : Promise.reject(e)));
    await share.publish(letter(), '048213');
    for (let i = 0; i < 12; i++) expect(await need()).toEqual(['ask', 0]); // only opening the link costs nothing
    expect(await need('048214')).toEqual(['wrong', 9]);
    expect(await need('000000')).toEqual(['wrong', 8]);
    expect((await loadLetter(CODE, '048213'))?.name).toBe('Test');
    // The right one starts the count again. Many at once don't get more tries.
    const all = await Promise.all(Array.from({ length: 14 }, (_, i) => need(String(100000 + i))));
    expect(all.filter((r) => r?.[0] === 'wrong')).toHaveLength(9);
    expect(all.filter((r) => r?.[0] === 'locked')).toHaveLength(5);
    expect(await need('048213')).toEqual(['locked', 0]);
    // The sender makes a new code, the old one is worth nothing.
    await share.publish(letter(), '777777');
    expect(await need('048213')).toEqual(['wrong', 9]);
    expect((await loadLetter(CODE, '777777'))?.name).toBe('Test');
    await share.publish(letter(), null);
    expect((await loadLetter(CODE))?.name).toBe('Test');
    expect((await loadLetter(CODE, '123456'))?.name).toBe('Test');
    for (const s of sent) for (const pin of ['048213', '777777']) expect(JSON.parse(s)[1].headers?.['X-Pin-Proof'] ?? '').not.toBe(pin);
  }, 60_000);

  it('knows "can’t be reached" from "doesn’t exist"', async () => {
    expect(await loadLetter('nobody-abcdefgh')).toBeNull();
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith(SITE)) return new Response('no', { status: 404 });
      throw new TypeError('network');
    });
    await expect(loadLetter(CODE)).rejects.toBeInstanceOf(LetterUnreachable);
  });
});

describe('letters', () => {
  it('are stored as they came, with safe headers and only a hash of the token', async () => {
    const put = await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    expect(put.status).toBe(200);
    const res = await send('GET', `/letters/${hash}`);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    const text = await res.text();
    expect(text).toBe(sealed);
    expect((await unseal<Letter>(JSON.parse(text), CODE)).name).toBe('Test');
    const meta = (await (await bucket()).head(`letters/${hash}`))!.customMetadata!;
    expect(Object.keys(meta).sort()).toEqual(['expiresAt', 'token']);
    expect(meta.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('can only be changed or deleted with their token', async () => {
    await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    const other = 'b'.repeat(43);
    expect((await send('PUT', `/letters/${hash}`, { body: sealed, token: other })).status).toBe(403);
    expect((await send('DELETE', `/letters/${hash}`, { token: other })).status).toBe(403);
    expect((await send('PUT', `/letters/${hash}`, { body: sealed })).status).toBe(400);
    expect((await send('DELETE', `/letters/${hash}`)).status).toBe(400);
    expect((await send('PUT', `/letters/${hash}`, { body: sealed, token: 'short' })).status).toBe(400);
    expect((await send('GET', `/letters/${hash}`)).status).toBe(200);
    expect((await send('DELETE', `/letters/${hash}`, { token: TOKEN })).status).toBe(200);
    expect((await send('GET', `/letters/${hash}`)).status).toBe(404);
    expect((await send('DELETE', `/letters/${hash}`, { token: TOKEN })).status).toBe(404);
  });

  it('with digits are not handed out without the proof', async () => {
    const proof = 'c'.repeat(64);
    const put = (headers = {}) => send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN, headers });
    expect((await put({ 'X-Pin-Proof': '123456' })).status).toBe(400);
    expect((await put({ 'X-Pin-Proof': proof })).status).toBe(200);
    const res = await send('GET', `/letters/${hash}`);
    expect(res.status).toBe(401);
    expect(await res.text()).toBe('{"error":"pin"}');
    const meta = (await (await bucket()).head(`letters/${hash}`))!.customMetadata!;
    expect(meta.pin).toMatch(/^[0-9a-f]{64}$/);
    expect(meta.pin).not.toBe(proof);
    expect((await send('GET', `/letters/${hash}`, { headers: { 'X-Pin-Proof': meta.pin } })).status).toBe(403);
    expect(await (await send('GET', `/letters/${hash}`, { headers: { 'X-Pin-Proof': proof } })).text()).toBe(sealed);
  });

  it('two people can’t both create the same one', async () => {
    const both = await Promise.all(['c', 'd'].map((t) => send('PUT', `/letters/${hash}`, { body: sealed, token: t.repeat(43) })));
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('end: old ones can’t be read, and the hourly job deletes them', async () => {
    const b = await bucket();
    const past = new Date(Date.now() - 3 * 86400e3).toISOString();
    const put = (key: string, expiresAt: string) => b.put(key, sealed, { customMetadata: { expiresAt, token: 'x' } });
    const [read, cleaned, updated] = ['1', '2', '3'].map((c) => c.repeat(64));
    await put(`letters/${read}`, past);
    await put(`letters/${cleaned}`, past);
    await put(`letters/${updated}`, new Date(Date.now() + 86400e3).toISOString());
    await b.put(`expires/${past.slice(0, 10)}/letters/${cleaned}`, '');
    await b.put(`expires/${past.slice(0, 10)}/letters/${updated}`, '');
    await b.put(`expires/2999-01-01/letters/${updated}`, '');

    expect((await send('GET', `/letters/${read}`)).status).toBe(404);
    expect(await b.head(`letters/${read}`)).toBeNull();
    expect((await server.getWorker().scheduled({ cron: '17 * * * *' })).outcome).toBe('ok');
    expect(await b.head(`letters/${cleaned}`)).toBeNull();
    expect(await b.head(`letters/${updated}`)).not.toBeNull();
    expect((await b.list({ prefix: 'expires/' })).objects.map((o) => o.key)).toEqual([`expires/2999-01-01/letters/${updated}`]);
    // Someone else's expired letter is no obstacle.
    await put(`letters/${read}`, past);
    expect((await send('PUT', `/letters/${read}`, { body: sealed, token: TOKEN })).status).toBe(200);
  });

  it('are at most 8 MB, whether the length is given or not', async () => {
    const stream = (total: number) => {
      let left = total;
      const s = { sent: 0, body: null as unknown as ReadableStream };
      s.body = new ReadableStream({
        pull(c) {
          const n = Math.min(left, 65536);
          if (!n) return c.close();
          left -= n;
          s.sent += n;
          c.enqueue(new Uint8Array(n).fill(65));
        },
      });
      return s;
    };
    expect((await send('PUT', `/letters/${hash}`, { body: sized(MAX + 1), token: TOKEN })).status).toBe(413);
    // The connection may be cut while it's still sending; what counts is that nothing is stored.
    const res = await send('PUT', `/letters/${hash}`, { body: stream(MAX * 2).body, token: TOKEN }).catch(() => null);
    expect(res?.status ?? 413).toBe(413);
    expect((await send('GET', `/letters/${hash}`)).status).toBe(404);
    // As large as possible: the data comes in groups of 4 characters.
    const head = sized(100).indexOf('"data":"') + 8;
    const fits = sized(MAX - ((MAX - head - 2) % 4));
    expect((await send('PUT', `/letters/${hash}`, { body: fits, token: TOKEN })).status).toBe(200);
    const chunked = new Blob([sealed]).stream();
    expect((await send('PUT', `/letters/${hash}`, { body: chunked, token: TOKEN })).status).toBe(200);
  });

  it('must look like a letter file', async () => {
    const bad = [
      '', 'hello', '{}', JSON.stringify({ hello: 'world' }), sealed.slice(0, -1), `${sealed} `, sealed.replace('"v":1', '"v":2'),
      sealed.replace(/"data":"(.{40})/, '"data":"<html><script>alert(1)</script>-------'), sealed.replace('"}', '","x":1}'),
    ];
    for (const body of bad) expect((await send('PUT', `/letters/${hash}`, { body, token: TOKEN })).status, body.slice(0, 30)).toBe(400);
    expect((await send('GET', `/letters/${hash}`)).status).toBe(404);
  });
});

describe('limits', () => {
  it('5 uploads a minute per person, others are not affected', async () => {
    const put = (as: string) => send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN, as });
    // A minute may turn over in the middle; then it takes a few more.
    let res = await put('2001:db8:1:2::1');
    for (let i = 0; i < 11 && res.status === 200; i++) res = await put(`2001:db8:1:2::${i}`);
    expect(res.status).toBe(429);
    const wait = Number(res.headers.get('retry-after'));
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
    expect((await put('2001:db8:1:3::1')).status).toBe(200);
    expect((await send('GET', `/letters/${hash}`, { as: '2001:db8:1:2::1' })).status).toBe(200);
  });

  it('20 uploads a day, and nothing that says who it was', async () => {
    const as = '203.0.113.9';
    expect((await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN, as })).status).toBe(200);
    const sql = await server.getWorker().getDurableObjectStorage('LIMITS', { name: 'all' });
    await sql.exec('UPDATE hits SET n = 20, minute = 0');
    const res = await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN, as });
    expect(res.status).toBe(429);
    const midnight = 86400 - (Date.now() / 1000) % 86400;
    expect(Math.abs(Number(res.headers.get('retry-after')) - midnight)).toBeLessThan(5);
    expect(JSON.stringify(await sql.exec('SELECT * FROM hits'))).not.toContain('203');
    // The next day starts from nothing, with another salt.
    const [before] = (await sql.exec('SELECT salt FROM day')) as { salt: string }[];
    await sql.exec('UPDATE day SET day = day - 1');
    expect((await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN, as })).status).toBe(200);
    const [after] = (await sql.exec('SELECT salt FROM day')) as { salt: string }[];
    expect(after.salt).not.toBe(before.salt);
  });

  it('a total per day for everybody', async () => {
    await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    const sql = await server.getWorker().getDurableObjectStorage('LIMITS', { name: 'all' });
    await sql.exec('UPDATE day SET bytes = ?', 2 * 1024 ** 3 - 10);
    expect((await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN })).status).toBe(429);
  });

  it('one person is an IPv4 address or an IPv6 /64', () => {
    expect(person('203.0.113.9')).toBe('203.0.113.9');
    expect(person('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(person('2001:db8:1:2::1')).toBe(person('2001:0DB8:0001:0002:ffff:1:2:3'));
    expect(person('2001:db8::1')).toBe('2001:db8:0:0');
    expect(person('::1')).toBe('0:0:0:0');
    expect(person(null)).toBe('unknown');
  });
});

describe('who may ask', () => {
  it('only allowed sites get CORS headers, and only they can change something', async () => {
    const from = (Origin: string) => ({ headers: { Origin }, body: sealed, token: TOKEN });
    const ok = await send('PUT', `/letters/${hash}`, from(SITE));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE);
    for (const o of ['https://evil.example', `${SITE}.evil.example`, 'null', 'http://localhost:5173']) {
      const res = await send('PUT', `/letters/${hash}`, from(o));
      expect(res.status).toBe(403);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
    const pre = await send('OPTIONS', `/letters/${hash}`, { headers: { Origin: SITE, 'Access-Control-Request-Method': 'PUT' } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toContain('X-Delete-Token');
    expect(pre.headers.get('access-control-allow-methods')).toContain('DELETE');
    // Errors carry them too, otherwise the page can't tell what went wrong.
    const missing = await send('GET', `/letters/${'0'.repeat(64)}`, { headers: { Origin: SITE } });
    expect(missing.status).toBe(404);
    expect(missing.headers.get('access-control-allow-origin')).toBe(SITE);
  });

  it('unknown addresses are 404, wrong methods 405', async () => {
    for (const p of ['/', '/letters', '/letters/', '/letters/abc', `/letters/${hash.toUpperCase()}`, `/letters/${hash}/x`, '/admin'])
      expect((await send('GET', p)).status, p).toBe(404);
    const res = await send('POST', `/letters/${hash}`, { body: 'x' });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toContain('PUT');
    expect((await send('GET', `/letters/${hash}/report`)).status).toBe(405);
  });
});

describe('reports and the owner', () => {
  const auth = { headers: { Authorization: `Bearer ${ADMIN}` } };
  const report = (body: unknown, as?: string) => send('POST', `/letters/${hash}/report`, { body: JSON.stringify(body), as });

  it('a report is kept without saying who sent it; the owner reads and deletes it', async () => {
    expect((await report({ reason: 'spam' })).status).toBe(404); // no such letter
    await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    expect((await report({ reason: 'spam', message: ' look ', link: `${SITE}/letter/#${CODE}`, extra: 1 }, '198.51.100.7')).status).toBe(200);
    expect((await report({ reason: 'because' })).status).toBe(400);
    expect((await send('POST', `/letters/${hash}/report`, { body: 'nonsense' })).status).toBe(400);
    expect((await report({ reason: 'spam', message: 'x'.repeat(9000) })).status).toBe(413);

    const page = (await (await send('GET', '/admin/reports', auth)).json()) as { reports: Record<string, string>[] };
    expect(page.reports).toHaveLength(1);
    expect(page.reports[0]).toMatchObject({ letter: hash, reason: 'spam', message: 'look', link: `${SITE}/letter/#${CODE}` });
    expect(JSON.stringify(page)).not.toContain('198.51');
    expect(Object.keys(page.reports[0]).sort()).toEqual(['at', 'id', 'letter', 'link', 'message', 'reason']);
    expect((await send('DELETE', `/admin/reports/${page.reports[0].id}`, auth)).status).toBe(200);
    expect(await (await send('GET', '/admin/reports', auth)).json()).toEqual({ reports: [], cursor: null });
  });

  it('5 reports a day', async () => {
    await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    for (let i = 0; i < 5; i++) expect((await report({ reason: 'other' }, '198.51.100.7')).status).toBe(200);
    expect((await report({ reason: 'other' }, '198.51.100.7')).status).toBe(429);
  });

  it('a blocked letter is gone and can’t come back until it is unblocked', async () => {
    await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    expect((await send('POST', `/admin/letters/${hash}/block`, auth)).status).toBe(200);
    expect((await send('GET', `/letters/${hash}`)).status).toBe(404);
    const again = await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN });
    expect(again.status).toBe(403);
    expect(await again.json()).toEqual({ error: 'blocked' });
    await send('DELETE', `/admin/letters/${hash}/block`, auth);
    expect((await send('PUT', `/letters/${hash}`, { body: sealed, token: TOKEN })).status).toBe(200);
    expect((await send('DELETE', `/admin/letters/${hash}`, auth)).status).toBe(200);
    expect((await send('GET', `/letters/${hash}`)).status).toBe(404);
  });

  it('needs the right admin token', async () => {
    expect((await send('GET', '/admin/reports')).status).toBe(401);
    expect((await send('GET', '/admin/reports', { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
  });

  it('is off when no admin token is set', async () => {
    await server.update((o) => ({ ...o, workers: [{ configPath: 'wrangler.jsonc', secrets: { ALLOWED_ORIGINS: SITE } }] }));
    expect((await send('GET', '/admin/reports', auth)).status).toBe(404);
    expect((await send('GET', '/admin/reports', { headers: { Authorization: 'Bearer ' } })).status).toBe(404);
  });
});

it('nothing about anybody was logged', () => {
  const logs = JSON.stringify(server.getLogs());
  for (const secret of [hash, CODE, TOKEN, '10.0.']) expect(logs).not.toContain(secret);
});
