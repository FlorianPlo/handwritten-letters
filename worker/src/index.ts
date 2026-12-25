/**
 * Keeps encrypted letters so that they can be sent as a link. It only ever sees the encrypted file:
 * the code that opens it stays behind the # of the link, in the browsers of the two people.
 *
 *   letters/<hash>                  the encrypted file; expiry, hashed delete token and, if the sender chose
 *                                   6 digits, the hashed proof of them in its metadata
 *   reports/<time>-<random>         a report about a letter
 *   blocked/<hash>                  empty: this letter may not come back
 *   expires/<date>/<key>            empty: what to look at on that day. Lets the cron job find old
 *                                   things without going through everything.
 *
 * Never log anything about a request here (addresses, file names, tokens, links).
 */
import {
  CLEAN_BATCH, DAILY_BYTES, LETTER_LIFE, MAX_LETTER_BYTES, MAX_REPORT_BYTES, MIN_ADMIN_TOKEN, PIN_TRIES, REASONS, REPORT_LIFE,
} from './config';
import { isSealed } from './sealed';
import type { Limits } from './limits';
import { person } from './person';

export { Limits } from './limits';

export interface Env {
  BUCKET: R2Bucket;
  LIMITS: DurableObjectNamespace<Limits>;
  /** Comma-separated sites that may use this service, e.g. "https://letters.example". A port may be "*". */
  ALLOWED_ORIGINS?: string;
  /** Not set: no admin routes. */
  ADMIN_TOKEN?: string;
  DAILY_BYTES?: string | number;
}

/** An answer that ends the request early. */
class Stop extends Error {
  constructor(readonly status: number, readonly code: string, readonly headers: Record<string, string> = {}, readonly more: object = {}) {
    super(code);
  }
}

const SAFE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...SAFE_HEADERS, ...headers } });

export default {
  async fetch(req, env): Promise<Response> {
    const origin = req.headers.get('Origin');
    const allowed = !!origin && originAllowed(origin, env.ALLOWED_ORIGINS ?? '');
    let res: Response;
    try {
      res = await route(req, env, !origin || allowed);
    } catch (err) {
      if (err instanceof Stop) res = reply(err.status, { error: err.code, ...err.more }, err.headers);
      else {
        console.error('failed', err instanceof Error ? err.name : 'unknown');
        res = reply(500, { error: 'server' });
      }
    }
    res.headers.set('Vary', 'Origin');
    if (allowed) {
      res.headers.set('Access-Control-Allow-Origin', origin);
      res.headers.set('Access-Control-Expose-Headers', 'Retry-After, X-Pin');
    }
    return res;
  },

  async scheduled(_event, env): Promise<void> {
    await clean(env);
  },
} satisfies ExportedHandler<Env>;

async function route(req: Request, env: Env, originOk: boolean): Promise<Response> {
  const path = new URL(req.url).pathname;
  if (path.startsWith('/admin/')) return admin(req, env, path.slice('/admin/'.length));

  const m = path.match(/^\/letters\/([0-9a-f]{64})(\/report)?$/);
  if (!m) throw new Stop(404, 'not-found');
  const [, hash, report] = m;
  const methods = report ? ['POST'] : ['GET', 'PUT', 'DELETE'];

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...SAFE_HEADERS,
        'Access-Control-Allow-Methods': methods.join(', '),
        'Access-Control-Allow-Headers': 'Content-Type, X-Delete-Token, X-Pin-Proof',
        'Access-Control-Max-Age': '86400',
      },
    });
  }
  if (!methods.includes(req.method)) throw new Stop(405, 'method', { Allow: [...methods, 'OPTIONS'].join(', ') });
  // Reading is covered by CORS; changing something is refused outright for other sites.
  if (req.method !== 'GET' && !originOk) throw new Stop(403, 'origin');

  if (report) return addReport(req, env, hash);
  if (req.method === 'PUT') return putLetter(req, env, hash);
  if (req.method === 'DELETE') return deleteLetter(req, env, hash);
  return getLetter(req, env, hash);
}

// ---------------------------------------------------------------- letters

/**
 * No rate limit for reading: a code can't be guessed, R2 has no traffic costs, and the free plan's own
 * 100,000 requests a day stay below R2's free reads. Counting would need another write per read.
 */
async function getLetter(req: Request, env: Env, hash: string): Promise<Response> {
  const obj = await env.BUCKET.get(`letters/${hash}`);
  if (!obj) throw new Stop(404, 'not-found');
  if (expired(obj)) {
    await obj.body.cancel();
    await env.BUCKET.delete(obj.key);
    throw new Stop(404, 'not-found');
  }
  const pin = obj.customMetadata?.pin;
  if (pin) {
    try {
      await checkPin(req, env, hash, pin, Date.parse(obj.customMetadata!.expiresAt));
    } catch (err) {
      await obj.body.cancel();
      throw err;
    }
  }
  return new Response(obj.body, {
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(obj.size), ...(pin ? { 'X-Pin': '1' } : {}), ...SAFE_HEADERS },
  });
}

const tries = (env: Env, hash: string) => env.LIMITS.get(env.LIMITS.idFromName(`pin:${hash}`));

/**
 * The file is only given to someone who knows the digits. Otherwise anybody with the link could
 * download it and try all million of them at home.
 */
async function checkPin(req: Request, env: Env, hash: string, pin: string, expiresAt: number): Promise<void> {
  const proof = await proofHash(req);
  if (!proof) throw new Stop(401, 'pin');
  let left: number;
  try {
    left = await tries(env, hash).tryPin(PIN_TRIES, expiresAt);
  } catch {
    throw new Stop(503, 'server', { 'Retry-After': '60' });
  }
  if (left < 0) throw new Stop(423, 'pin-locked');
  if (!sameHash(pin, proof)) throw left ? new Stop(403, 'pin-wrong', {}, { left }) : new Stop(423, 'pin-locked');
  await tries(env, hash).forgetTries().catch(() => {});
}

async function putLetter(req: Request, env: Env, hash: string): Promise<Response> {
  const token = await tokenHash(req);
  const pin = await proofHash(req);
  const declared = declaredLength(req, MAX_LETTER_BYTES);
  // Before reading anything. A body of unknown length counts as the largest possible one.
  await limit(req, env, 'upload', declared ?? MAX_LETTER_BYTES);

  const key = `letters/${hash}`;
  const [old, blocked] = await Promise.all([env.BUCKET.head(key), env.BUCKET.head(`blocked/${hash}`)]);
  if (blocked) throw new Stop(403, 'blocked');
  if (old && !expired(old) && !sameHash(old.customMetadata?.token, token)) throw new Stop(403, 'token');

  const body = await readBody(req, MAX_LETTER_BYTES, declared);
  if (!isSealed(body)) throw new Stop(400, 'format');

  const expiresAt = new Date(Date.now() + LETTER_LIFE).toISOString();
  await remember(env, key, expiresAt);
  const saved = await env.BUCKET.put(key, body, {
    httpMetadata: { contentType: 'application/json' },
    customMetadata: { expiresAt, token, ...(pin ? { pin } : {}) },
    // Somebody else was faster: don't overwrite what hasn't been checked.
    onlyIf: old ? { etagMatches: old.etag } : new Headers({ 'If-None-Match': '*' }),
  });
  if (!saved) throw new Stop(409, 'busy', { 'Retry-After': '1' });
  // The sender opens it again with every upload.
  if (pin || old?.customMetadata?.pin) await tries(env, hash).forgetTries();
  // Blocked while this was uploading.
  if (await env.BUCKET.head(`blocked/${hash}`)) {
    await env.BUCKET.delete(key);
    throw new Stop(403, 'blocked');
  }
  return reply(200, { expiresAt });
}

async function deleteLetter(req: Request, env: Env, hash: string): Promise<Response> {
  const token = await tokenHash(req);
  const old = await env.BUCKET.head(`letters/${hash}`);
  if (!old) throw new Stop(404, 'not-found');
  if (!expired(old) && !sameHash(old.customMetadata?.token, token)) throw new Stop(403, 'token');
  await env.BUCKET.delete(old.key);
  if (old.customMetadata?.pin) await tries(env, hash).forgetTries().catch(() => {});
  return reply(200, { ok: true });
}

// ---------------------------------------------------------------- reports

async function addReport(req: Request, env: Env, hash: string): Promise<Response> {
  const declared = declaredLength(req, MAX_REPORT_BYTES);
  await limit(req, env, 'report', 0);
  const text = new TextDecoder().decode(await readBody(req, MAX_REPORT_BYTES, declared));
  let input: Record<string, unknown> | null = null;
  try {
    input = JSON.parse(text);
  } catch {
    /* refused below */
  }
  if (!input || typeof input !== 'object' || !REASONS.includes(String(input.reason))) throw new Stop(400, 'format');
  const old = await env.BUCKET.head(`letters/${hash}`);
  if (!old || expired(old)) throw new Stop(404, 'not-found');

  const cut = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REPORT_LIFE).toISOString();
  const key = `reports/${now.toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID().slice(0, 8)}`;
  await remember(env, key, expiresAt);
  await env.BUCKET.put(
    key,
    JSON.stringify({ at: now.toISOString(), letter: hash, reason: input.reason, message: cut(input.message, 2000), link: cut(input.link, 500) }),
    { httpMetadata: { contentType: 'application/json' }, customMetadata: { expiresAt } },
  );
  return reply(200, { ok: true });
}

// ---------------------------------------------------------------- admin

async function admin(req: Request, env: Env, path: string): Promise<Response> {
  // Not set up: the same answer as for any other unknown address.
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < MIN_ADMIN_TOKEN) throw new Stop(404, 'not-found');
  const given = req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
  if (!sameHash(await sha256(env.ADMIN_TOKEN), await sha256(given))) throw new Stop(401, 'admin-token', { 'WWW-Authenticate': 'Bearer' });

  if (path === 'reports') {
    if (req.method !== 'GET') throw new Stop(405, 'method', { Allow: 'GET' });
    const cursor = new URL(req.url).searchParams.get('cursor') ?? undefined;
    const page = await env.BUCKET.list({ prefix: 'reports/', limit: 50, cursor });
    const reports = await Promise.all(
      page.objects.map(async (o) => ({ id: o.key.slice('reports/'.length), ...(await (await env.BUCKET.get(o.key))?.json<object>()) })),
    );
    return reply(200, { reports, cursor: page.truncated ? page.cursor : null });
  }
  const report = path.match(/^reports\/([\w-]+)$/);
  if (report) {
    if (req.method !== 'DELETE') throw new Stop(405, 'method', { Allow: 'DELETE' });
    await env.BUCKET.delete(`reports/${report[1]}`);
    return reply(200, { ok: true });
  }
  const letter = path.match(/^letters\/([0-9a-f]{64})(\/block)?$/);
  if (letter) {
    const [, hash, block] = letter;
    if (block && req.method === 'POST') {
      // In this order, so that an upload running right now can't slip through (see putLetter).
      await env.BUCKET.put(`blocked/${hash}`, '');
      await env.BUCKET.delete(`letters/${hash}`);
      return reply(200, { ok: true });
    }
    if (req.method !== 'DELETE') throw new Stop(405, 'method', { Allow: block ? 'POST, DELETE' : 'DELETE' });
    await env.BUCKET.delete(block ? `blocked/${hash}` : `letters/${hash}`);
    return reply(200, { ok: true });
  }
  throw new Stop(404, 'not-found');
}

// ---------------------------------------------------------------- expiry

function expired(o: R2Object): boolean {
  return !(Date.parse(o.customMetadata?.expiresAt ?? '') > Date.now());
}

const remember = (env: Env, key: string, expiresAt: string) => env.BUCKET.put(`expires/${expiresAt.slice(0, 10)}/${key}`, '');

/** Deletes what has expired. The notes are sorted by date, so the first one from the future ends it. */
async function clean(env: Env): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const { objects } = await env.BUCKET.list({ prefix: 'expires/', limit: CLEAN_BATCH });
  const due = objects.map((o) => o.key).filter((k) => k.slice('expires/'.length, 'expires/'.length + 10) < today);
  if (!due.length) return;
  const keys = [...new Set(due.map((k) => k.slice('expires/0000-00-00/'.length)))];
  const heads = await Promise.all(keys.map((k) => env.BUCKET.head(k)));
  // Updated since: it has a newer note and stays.
  const gone = heads.filter((o) => o !== null).filter(expired).map((o) => o.key);
  if (gone.length) await env.BUCKET.delete(gone);
  await env.BUCKET.delete(due);
}

// ---------------------------------------------------------------- helpers

async function limit(req: Request, env: Env, kind: 'upload' | 'report', bytes: number): Promise<void> {
  const daily = Number(env.DAILY_BYTES) || DAILY_BYTES;
  let wait: number;
  try {
    wait = await env.LIMITS.get(env.LIMITS.idFromName('all')).take(person(req.headers.get('CF-Connecting-IP')), kind, bytes, daily);
  } catch {
    // Without counting nothing is accepted. Letters can still be read.
    throw new Stop(503, 'server', { 'Retry-After': '60' });
  }
  if (wait) throw new Stop(429, 'limit', { 'Retry-After': String(wait) });
}

function declaredLength(req: Request, max: number): number | null {
  const v = req.headers.get('Content-Length');
  if (v === null) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Stop(400, 'format');
  if (n > max) throw new Stop(413, 'too-large');
  return n;
}

/** Reads the body, and stops as soon as it gets longer than allowed. */
async function readBody(req: Request, max: number, declared: number | null): Promise<Uint8Array> {
  if (!req.body) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > (declared ?? max)) {
      await reader.cancel().catch(() => {});
      throw new Stop(413, 'too-large');
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

async function tokenHash(req: Request): Promise<string> {
  const token = req.headers.get('X-Delete-Token') ?? '';
  // 22 characters of base64url are 128 bits.
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(token)) throw new Stop(400, 'token-format');
  return sha256(token);
}

/** Hash of the proof that somebody knows the 6 digits (see pinProof in src/crypto.ts). Null: none given. */
async function proofHash(req: Request): Promise<string | null> {
  const proof = req.headers.get('X-Pin-Proof');
  if (proof === null) return null;
  if (!/^[0-9a-f]{64}$/.test(proof)) throw new Stop(400, 'pin-format');
  return sha256(proof);
}

async function sha256(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two SHA-256 hashes in constant time. */
function sameHash(a: string | undefined, b: string): boolean {
  const enc = new TextEncoder();
  const [x, y] = [enc.encode(a ?? ''), enc.encode(b)];
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
}

function originAllowed(origin: string, list: string): boolean {
  return list.split(',').map((s) => s.trim()).filter(Boolean).some((o) =>
    o.endsWith(':*') ? origin === o.slice(0, -2) || (origin.startsWith(o.slice(0, -1)) && /^\d+$/.test(origin.slice(o.length - 1))) : origin === o,
  );
}
