import { newCode } from './codes';
import { cryptoAvailable, fileNameFor, pinProof, seal, secretFor, unseal, type Sealed } from './crypto';
import { normalizeSurface } from './migrate';
import type { CardFormat, Letter, LetterInput, LetterMeta, Surface } from './types';

/** A letter being written. Lives in the browser (IndexedDB), mirrored to the dev server if there is one. */
export interface Draft {
  slug: string;
  name: string;
  /** Missing in older drafts: portrait. */
  format?: CardFormat;
  front: Surface;
  back: Surface;
  photo: string | null;
  /** Code of the saved letter, once saved. */
  savedId: string | null;
  /** Changes since the last save. */
  dirty: boolean;
  updatedAt: number;
}

/** A draft with nothing on it. It must never replace one that has content. */
export function isEmptyDraft(d: Draft): boolean {
  return !d.front.items.length && !d.back.items.length && !d.front.background && !d.front.preset && !d.photo;
}

export function normalizeDraft(d: Draft): Draft {
  return { ...d, front: normalizeSurface(d.front), back: normalizeSurface(d.back), photo: d.photo ?? null };
}

export function normalizeLetter(l: Letter): Letter {
  return { ...l, front: normalizeSurface(l.front), back: normalizeSurface(l.back), photo: l.photo ?? null };
}

// ---------------------------------------------------------------- IndexedDB

const DB = 'handwritten-letters';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'slug' });
      if (!db.objectStoreNames.contains('letters')) db.createObjectStore('letters', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Drafts from the first version of this tool (different database name). Copied once. */
async function migrateOldDrafts(): Promise<void> {
  if (localStorage.getItem('hl-migrated')) return;
  localStorage.setItem('hl-migrated', '1');
  const old = await new Promise<IDBDatabase | null>((resolve) => {
    const req = indexedDB.open('thanks-2026', 1);
    req.onupgradeneeded = () => req.transaction?.abort(); // didn't exist: don't create it
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  if (!old) return;
  const list = await new Promise<Draft[]>((resolve) => {
    const req = old.transaction('drafts', 'readonly').objectStore('drafts').getAll();
    req.onsuccess = () => resolve(req.result as Draft[]);
    req.onerror = () => resolve([]);
  });
  old.close();
  for (const d of list) await drafts.put(normalizeDraft({ ...d, savedId: null, dirty: true }));
}

export const drafts = {
  all: async () => {
    await migrateOldDrafts().catch(() => {});
    return (await idb<Draft[]>('drafts', 'readonly', (s) => s.getAll())).map(normalizeDraft);
  },
  get: async (slug: string) => {
    const d = await idb<Draft | undefined>('drafts', 'readonly', (s) => s.get(slug));
    return d && normalizeDraft(d);
  },
  put: (d: Draft) => idb('drafts', 'readwrite', (s) => s.put(d)),
  remove: (slug: string) => idb('drafts', 'readwrite', (s) => s.delete(slug)),
};

// ---------------------------------------------------------------- server (dev) or browser

/** URL of something at the site root, from any page (works in sub-folders, e.g. GitHub Pages). */
export function rootUrl(path: string): string {
  return new URL(`../${path}`, new URL('.', location.href)).href;
}

async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(rootUrl(`api/${path}`), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

export type Mode = 'server' | 'browser';

/** "server" when the page runs on `npm run dev` (letters become files on that computer). */
export async function detectMode(): Promise<Mode> {
  try {
    const res = await fetch(rootUrl('api/letters'));
    if (res.ok && res.headers.get('content-type')?.includes('json')) return 'server';
  } catch {
    /* static hosting */
  }
  return 'browser';
}

export interface LetterStore {
  mode: Mode;
  list(): Promise<LetterMeta[]>;
  get(id: string): Promise<Letter>;
  create(input: LetterInput): Promise<Letter>;
  update(id: string, input: LetterInput): Promise<Letter>;
  remove(id: string): Promise<void>;
  /** Mirror of a draft (server mode only). */
  putDraft(d: Draft): Promise<void>;
  removeDraft(slug: string): Promise<void>;
  listDrafts(): Promise<Draft[]>;
}

const serverStore: LetterStore = {
  mode: 'server',
  list: () => json('GET', 'letters'),
  get: async (id) => normalizeLetter(await json('GET', `letters/${id}`)),
  create: (input) => json('POST', 'letters', input),
  update: (id, input) => json('PUT', `letters/${id}`, input),
  remove: async (id) => void (await json('DELETE', `letters/${id}`)),
  putDraft: async (d) => void (await json('PUT', `drafts/${d.slug}`, d)),
  removeDraft: async (slug) => void (await json('DELETE', `drafts/${slug}`)),
  listDrafts: async () => (await json<Draft[]>('GET', 'drafts')).map(normalizeDraft),
};

const browserStore: LetterStore = {
  mode: 'browser',
  list: async () =>
    (await idb<Letter[]>('letters', 'readonly', (s) => s.getAll()))
      .map(({ id, name, slug, createdAt, updatedAt }) => ({ id, name, slug, createdAt, updatedAt }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  get: async (id) => {
    const l = await idb<Letter | undefined>('letters', 'readonly', (s) => s.get(id));
    if (!l) throw new Error('404 not found');
    return normalizeLetter(l);
  },
  create: async (input) => {
    const now = new Date().toISOString();
    const l: Letter = { ...input, v: 2, id: newCode(input.slug), createdAt: now, updatedAt: now };
    await idb('letters', 'readwrite', (s) => s.put(l));
    return l;
  },
  update: async (id, input) => {
    const prev = await browserStore.get(id);
    const l: Letter = { ...input, v: 2, id, createdAt: prev.createdAt, updatedAt: new Date().toISOString() };
    await idb('letters', 'readwrite', (s) => s.put(l));
    return l;
  },
  remove: async (id) => void (await idb('letters', 'readwrite', (s) => s.delete(id))),
  putDraft: async () => {},
  removeDraft: async () => {},
  listDrafts: async () => [],
};

/** Puts a saved letter back (from a backup) if this browser doesn't have it, or only an older version. */
export async function putLetter(l: Letter): Promise<boolean> {
  const have = await idb<Letter | undefined>('letters', 'readonly', (s) => s.get(l.id));
  if (have && have.updatedAt >= l.updatedAt) return false;
  await idb('letters', 'readwrite', (s) => s.put(normalizeLetter(l)));
  return true;
}

export async function letterStore(): Promise<LetterStore> {
  return (await detectMode()) === 'server' ? serverStore : browserStore;
}

// ---------------------------------------------------------------- links and files

export function letterUrl(code: string): string {
  return `${rootUrl('letter/')}#${code}`;
}

/** The encrypted file a static host serves for this letter. */
export async function letterFile(letter: Letter, pin?: string): Promise<{ name: string; content: string }> {
  return { name: `${await fileNameFor(letter.id)}.json`, content: JSON.stringify(await seal(letter, secretFor(letter.id, pin))) };
}

/** Address of the link service, set when the site is built. Empty: this copy of the site has none. */
export function linkApi(): string {
  const v = String(import.meta.env.VITE_LINK_API ?? '').trim().replace(/\/+$/, '');
  return v.startsWith('/') ? new URL(v, location.origin).href : v;
}

/** The letter may well exist, but nobody could be asked. */
export class LetterUnreachable extends Error {}

/** The sender protected the letter with 6 digits. */
export class PinNeeded extends Error {
  constructor(readonly why: 'ask' | 'wrong' | 'locked', /** Tries left. */ readonly left = 0) {
    super(why);
  }
}

const fromService = new WeakSet<Letter>();
/** Did this letter come from the link service (and not from this site or this browser)? */
export function isFromService(l: Letter): boolean {
  return fromService.has(l);
}

/**
 * Recipient side: find a letter by its code. Throws LetterUnreachable when it can't be looked up right now,
 * and PinNeeded when `pin` is missing or wrong.
 */
export async function loadLetter(code: string, pin?: string): Promise<Letter | null> {
  // Preview of an unsaved draft on this device.
  if (code.startsWith('draft:')) {
    const d = await drafts.get(code.slice(6));
    if (!d) return null;
    const now = new Date().toISOString();
    return { ...d, w: 1000, v: 2, id: code, createdAt: now, updatedAt: now };
  }
  // Saved in this browser (writer looking at their own letter).
  try {
    const own = await idb<Letter | undefined>('letters', 'readonly', (s) => s.get(code));
    if (own) return normalizeLetter(own);
  } catch {
    /* ignore */
  }
  let unreachable = false;
  if (cryptoAvailable()) {
    const file = await fileNameFor(code);
    const open = async (res: Response, secret = code) => normalizeLetter(await unseal<Letter>((await res.json()) as Sealed, secret));
    // Published, encrypted file on this site.
    const own = await fetch(rootUrl(`letters/${file}.json`), { cache: 'no-store' }).catch(() => null);
    if (!own) unreachable = true;
    if (own?.ok) {
      try {
        return await open(own);
      } catch {
        /* not a letter (some hosts answer everything with a page) */
      }
    }
    // Sent through the link service. It only learns the file name, never the code.
    const api = linkApi();
    if (api) {
      const headers: Record<string, string> = pin ? { 'X-Pin-Proof': await pinProof(code, pin) } : {};
      const res = await fetch(`${api}/letters/${file}`, { headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => null);
      if (res && [401, 403, 423].includes(res.status)) {
        const why = (await res.json().catch(() => null)) as { error?: string; left?: number } | null;
        if (why?.error === 'pin') throw new PinNeeded('ask');
        if (why?.error === 'pin-wrong') throw new PinNeeded('wrong', why.left);
        if (why?.error === 'pin-locked') throw new PinNeeded('locked');
      }
      if (!res || (!res.ok && res.status !== 404)) unreachable = true;
      if (res?.ok) {
        try {
          // Without the header the letter has no digits (any more), whatever was typed.
          const l = await open(res, res.headers.get('X-Pin') ? secretFor(code, pin) : code);
          fromService.add(l);
          return l;
        } catch {
          // Cut off on the way, most likely.
          unreachable = true;
        }
      }
    }
  }
  // Dev server over plain http (e.g. the iPad on the LAN), where WebCrypto isn't available.
  // Only there: anywhere else this would hand the code to the web host.
  if (!cryptoAvailable() && (await detectMode()) === 'server') {
    try {
      return normalizeLetter(await json<Letter>('GET', `letters/${code}`));
    } catch {
      return null;
    }
  }
  if (unreachable) throw new LetterUnreachable();
  return null;
}

export function download(name: string, content: string, type = 'application/json'): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Works on plain http too (the iPad talks to the dev server over the LAN). An open <dialog> has to be passed as `inside`: nothing outside it can be selected. */
export async function copyText(text: string, inside: HTMLElement = document.body): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  inside.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}
