/**
 * Two jobs:
 *  - dev server: a small file API so letters written on the iPad are saved as JSON
 *    files in ./letters (gitignored) on the computer running `npm run dev`.
 *  - build: every letter in ./letters and ./examples is encrypted with its own code and
 *    written to dist/letters/<hash>.json. Nothing readable ends up in the built site.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { CODE_RE, newCode } from '../src/codes';
import { fileNameFor, seal } from '../src/crypto';
import type { Letter, LetterInput, LetterMeta } from '../src/types';

const LETTERS = resolve('letters');
const DRAFTS = join(LETTERS, 'drafts');
const TRASH = join(LETTERS, 'deleted');
const EXAMPLES = resolve('examples');
const SLUG_RE = /^[a-z0-9-]{1,24}$/;

async function readDir<T>(dir: string): Promise<T[]> {
  let names: string[] = [];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.json'));
  } catch {
    return [];
  }
  const out: T[] = [];
  for (const n of names) {
    try {
      out.push(JSON.parse(await readFile(join(dir, n), 'utf8')));
    } catch {
      /* skip broken file */
    }
  }
  return out;
}

async function allLetters(): Promise<Letter[]> {
  return [...(await readDir<Letter>(LETTERS)), ...(await readDir<Letter>(EXAMPLES))];
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function body<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 60 * 1024 * 1024) throw new Error('too large');
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

function validInput(l: LetterInput): boolean {
  return !!l && typeof l.name === 'string' && l.name.length > 0 && SLUG_RE.test(l.slug) && !!l.front && !!l.back;
}

async function moveToTrash(dir: string, file: string): Promise<void> {
  await mkdir(TRASH, { recursive: true });
  await rename(join(dir, file), join(TRASH, `${Date.now()}-${file}`)).catch(() => {});
}

async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  const method = req.method ?? 'GET';
  await mkdir(DRAFTS, { recursive: true });

  if (path === 'letters' && method === 'GET') {
    const metas: LetterMeta[] = (await readDir<Letter>(LETTERS)).map(({ id, name, slug, createdAt, updatedAt }) => ({
      id, name, slug, createdAt, updatedAt,
    }));
    metas.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return send(res, 200, metas);
  }
  if (path === 'letters' && method === 'POST') {
    const input = await body<LetterInput>(req);
    if (!validInput(input)) return send(res, 400, { error: 'invalid letter' });
    const now = new Date().toISOString();
    const letter: Letter = { ...input, v: 2, id: newCode(input.slug), createdAt: now, updatedAt: now };
    await writeFile(join(LETTERS, `${letter.id}.json`), JSON.stringify(letter));
    return send(res, 200, letter);
  }
  const lm = path.match(/^letters\/([a-z0-9-]+)$/);
  if (lm && CODE_RE.test(lm[1])) {
    const file = `${lm[1]}.json`;
    const all = await allLetters();
    const prev = all.find((l) => l.id === lm[1]);
    if (method === 'GET') return prev ? send(res, 200, prev) : send(res, 404, { error: 'not found' });
    if (method === 'PUT') {
      if (!prev) return send(res, 404, { error: 'not found' });
      const input = await body<LetterInput>(req);
      if (!validInput(input)) return send(res, 400, { error: 'invalid letter' });
      const letter: Letter = { ...input, v: 2, id: prev.id, createdAt: prev.createdAt, updatedAt: new Date().toISOString() };
      await writeFile(join(LETTERS, file), JSON.stringify(letter));
      return send(res, 200, letter);
    }
    if (method === 'DELETE') {
      await moveToTrash(LETTERS, file);
      return send(res, 200, { ok: true });
    }
  }
  if (path === 'drafts' && method === 'GET') return send(res, 200, await readDir(DRAFTS));
  const dm = path.match(/^drafts\/([a-z0-9-]{1,24})$/);
  if (dm) {
    const file = `${dm[1]}.json`;
    if (method === 'GET') {
      const d = (await readDir<{ slug: string }>(DRAFTS)).find((x) => x.slug === dm[1]);
      return d ? send(res, 200, d) : send(res, 404, { error: 'not found' });
    }
    if (method === 'PUT') {
      await writeFile(join(DRAFTS, file), JSON.stringify(await body(req)));
      return send(res, 200, { ok: true });
    }
    if (method === 'DELETE') {
      await moveToTrash(DRAFTS, file);
      return send(res, 200, { ok: true });
    }
  }
  send(res, 404, { error: 'not found' });
}

export function letters(): Plugin {
  return {
    name: 'handwritten-letters',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        try {
          if (path.startsWith('/api/')) return await api(req, res, path.slice(5));
          // Same encrypted files the built site serves, made on the fly.
          const m = path.match(/^\/letters\/([0-9a-f]{64})\.json$/);
          if (m) {
            for (const l of await allLetters()) {
              if ((await fileNameFor(l.id)) === m[1]) return send(res, 200, await seal(l, l.id));
            }
            return send(res, 404, { error: 'not found' });
          }
        } catch (err) {
          return send(res, 500, { error: String(err) });
        }
        next();
      });
    },
    async generateBundle() {
      for (const l of await allLetters()) {
        this.emitFile({
          type: 'asset',
          fileName: `letters/${await fileNameFor(l.id)}.json`,
          source: JSON.stringify(await seal(l, l.id)),
        });
      }
    },
  };
}
