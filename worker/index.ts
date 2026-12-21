import type { Letter, LetterInput, LetterMeta } from '../src/types';

interface Env {
  ASSETS: Fetcher;
  LETTERS: KVNamespace;
  ADMIN_PASSWORD?: string;
}

const NOINDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
const MAX_BODY = 20 * 1024 * 1024;
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...NOINDEX },
  });
}

function withNoindex(res: Response): Response {
  const r = new Response(res.body, res);
  r.headers.set('X-Robots-Tag', NOINDEX['X-Robots-Tag']);
  return r;
}

function randomCode(len = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

function isAdmin(req: Request, env: Env): boolean {
  const pw = env.ADMIN_PASSWORD;
  if (!pw) return false;
  const auth = req.headers.get('Authorization') ?? '';
  return auth.startsWith('Bearer ') && timingSafeEqual(auth.slice(7), pw);
}

/** Per-isolate limit on failed code lookups. Weak, but stops casual guessing. */
const failures = new Map<string, { n: number; reset: number }>();
function tooManyFailures(ip: string): boolean {
  const f = failures.get(ip);
  return !!f && f.reset > Date.now() && f.n >= 15;
}
function recordFailure(ip: string): void {
  const now = Date.now();
  const f = failures.get(ip);
  if (!f || f.reset < now) failures.set(ip, { n: 1, reset: now + 10 * 60_000 });
  else f.n++;
}

const CODE_RE = /^[a-z0-9-]{3,40}$/;

function validInput(x: unknown): x is LetterInput {
  const l = x as LetterInput;
  const surf = (s: unknown) =>
    !!s && typeof s === 'object' && Array.isArray((s as { strokes: unknown }).strokes) &&
    typeof (s as { h: unknown }).h === 'number';
  return (
    !!l && typeof l.name === 'string' && l.name.length > 0 && l.name.length < 80 &&
    typeof l.slug === 'string' && /^[a-z0-9-]{1,24}$/.test(l.slug) &&
    surf(l.front) && surf(l.back)
  );
}

async function readInput(req: Request): Promise<LetterInput | Response> {
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > MAX_BODY) return json({ error: 'too large' }, 413);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  if (!validInput(body)) return json({ error: 'invalid letter' }, 400);
  return body;
}

function meta(l: Letter): Omit<LetterMeta, 'id'> {
  return { name: l.name, slug: l.slug, createdAt: l.createdAt, updatedAt: l.updatedAt };
}

async function admin(req: Request, env: Env, rest: string): Promise<Response> {
  if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);

  // GET /letters → list (admin only; there is no public index)
  if (rest === 'letters' && req.method === 'GET') {
    const out: LetterMeta[] = [];
    let cursor: string | undefined;
    do {
      const page = await env.LETTERS.list<Omit<LetterMeta, 'id'>>({ prefix: 'letter:', cursor });
      for (const k of page.keys) if (k.metadata) out.push({ id: k.name.slice(7), ...k.metadata });
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return json(out);
  }

  // POST /letters → create with a fresh code
  if (rest === 'letters' && req.method === 'POST') {
    const input = await readInput(req);
    if (input instanceof Response) return input;
    let id = '';
    for (let i = 0; i < 5; i++) {
      id = `${input.slug}-${randomCode()}`;
      if (!(await env.LETTERS.get(`letter:${id}`))) break;
    }
    const now = new Date().toISOString();
    const letter: Letter = { ...input, id, createdAt: now, updatedAt: now };
    await env.LETTERS.put(`letter:${id}`, JSON.stringify(letter), { metadata: meta(letter) });
    return json({ id });
  }

  // Drafts: a server copy of what's on the iPad, so nothing lives only in Safari.
  if (rest === 'drafts' && req.method === 'GET') {
    const out: unknown[] = [];
    let cursor: string | undefined;
    do {
      const page = await env.LETTERS.list({ prefix: 'draft:', cursor });
      for (const k of page.keys) {
        const v = await env.LETTERS.get(k.name, 'json');
        if (v) out.push(v);
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return json(out);
  }
  const d = rest.match(/^drafts\/([a-z0-9-]{1,24})$/);
  if (d) {
    const key = `draft:${d[1]}`;
    if (req.method === 'GET') {
      const v = await env.LETTERS.get(key);
      return v ? new Response(v, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : json({ error: 'not found' }, 404);
    }
    if (req.method === 'PUT') {
      const input = await readInput(req);
      if (input instanceof Response) return input;
      if (input.slug !== d[1]) return json({ error: 'slug mismatch' }, 400);
      await env.LETTERS.put(key, JSON.stringify(input));
      return json({ ok: true });
    }
    if (req.method === 'DELETE') {
      await env.LETTERS.delete(key);
      return json({ ok: true });
    }
  }

  const m = rest.match(/^letters\/([a-z0-9-]+)$/);
  if (m) {
    const key = `letter:${m[1]}`;
    if (req.method === 'GET') {
      const v = await env.LETTERS.get(key);
      return v ? new Response(v, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : json({ error: 'not found' }, 404);
    }
    if (req.method === 'PUT') {
      const prev = await env.LETTERS.get<Letter>(key, 'json');
      if (!prev) return json({ error: 'not found' }, 404);
      const input = await readInput(req);
      if (input instanceof Response) return input;
      const letter: Letter = { ...input, id: prev.id, createdAt: prev.createdAt, updatedAt: new Date().toISOString() };
      await env.LETTERS.put(key, JSON.stringify(letter), { metadata: meta(letter) });
      return json({ id: letter.id });
    }
    if (req.method === 'DELETE') {
      await env.LETTERS.delete(key);
      return json({ ok: true });
    }
  }
  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    // Public: exactly one letter by its code.
    const pub = path.match(/^\/danke\/api\/letter\/([^/]+)$/);
    if (pub && req.method === 'GET') {
      const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
      if (tooManyFailures(ip)) return json({ error: 'rate limited' }, 429);
      const code = decodeURIComponent(pub[1]).toLowerCase();
      const v = CODE_RE.test(code) ? await env.LETTERS.get(`letter:${code}`) : null;
      if (!v) {
        recordFailure(ip);
        return json({ error: 'not found' }, 404);
      }
      return new Response(v, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', ...NOINDEX },
      });
    }

    if (path.startsWith('/danke/api/admin/')) return admin(req, env, path.slice('/danke/api/admin/'.length));
    if (path.startsWith('/danke/api/')) return json({ error: 'not found' }, 404);

    // Recipient page: /l/<code> (and /l/ for the code form) all serve the same HTML.
    if (path === '/l' || path.startsWith('/l/')) {
      const res = await env.ASSETS.fetch(new Request(new URL('/danke/letter/', url), req));
      return withNoindex(res);
    }

    return withNoindex(await env.ASSETS.fetch(req));
  },
} satisfies ExportedHandler<Env>;
