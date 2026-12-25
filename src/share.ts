/** Private links through the link service (worker/). The code in the link never gets there, only the encrypted file. */
import { CODE_RE, PIN_RE } from './codes';
import { cryptoAvailable, fileNameFor, pinProof } from './crypto';
import { letterFile, linkApi, rootUrl } from './store';
import type { Letter } from './types';

/** What the sender's browser keeps about a link it created. Never contains anything the server could open the letter with. */
export interface Share {
  /** Letter id (= code in the link). */
  id: string;
  /** Lets the sender update or delete the uploaded letter. */
  token: string;
  /** ISO date after which the service deletes it. */
  expiresAt: string;
  /** `updatedAt` of the letter version that is online. */
  version: string;
  /** The 6 digits the recipient needs besides the link, if there are any. */
  pin?: string;
}

/** Same as MAX_LETTER_BYTES in worker/src/config.ts. */
export const MAX_LINK_BYTES = 8 * 1024 * 1024;

export type LinkProblem = 'size' | 'limit' | 'offline' | 'service' | 'denied' | 'blocked' | 'gone';

export class LinkError extends Error {
  constructor(readonly kind: LinkProblem, /** Seconds. */ readonly retryAfter = 0) {
    super(kind);
  }
}

/** Whether this copy of the site has a link service that can be used here. */
export function linksOn(): boolean {
  return !!linkApi() && cryptoAvailable();
}
/** There is a link service, but this page was opened over plain http, where browsers don't encrypt. */
export function linksNeedHttps(): boolean {
  return !!linkApi() && !cryptoAvailable();
}

// ---------------------------------------------------------------- what this browser remembers

const KEY = 'hl-shares';
const TOKEN_RE = /^[A-Za-z0-9_-]{22,128}$/;
/** Used as well when the browser refuses to store anything. */
let memory: Share[] = [];

function read(): Share[] {
  try {
    const v = localStorage.getItem(KEY);
    if (v) memory = (JSON.parse(v) as unknown[]).filter(isShare);
  } catch {
    /* keep what's in memory */
  }
  return memory;
}
function write(list: Share[]): void {
  memory = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* private mode or full */
  }
}
function isShare(v: unknown): v is Share {
  const s = v as Share | null;
  return (
    !!s && typeof s === 'object' && typeof s.id === 'string' && CODE_RE.test(s.id) && typeof s.token === 'string' && TOKEN_RE.test(s.token) &&
    typeof s.expiresAt === 'string' && typeof s.version === 'string' && (s.pin === undefined || (typeof s.pin === 'string' && PIN_RE.test(s.pin)))
  );
}
/** An upload that was started but never confirmed is stored without a version. */
const confirmed = (s: Share) => !!s.version;
const online = (s: Share) => confirmed(s) && Date.parse(s.expiresAt) > Date.now();
const remember = (s: Share) => write([...read().filter((x) => x.id !== s.id), s]);
const forget = (id: string) => write(read().filter((x) => x.id !== id));

/** Also a link that has run out, until the letter is uploaded again (see `expiresAt`). */
export function shareFor(id: string): Share | null {
  return read().find((s) => s.id === id && confirmed(s)) ?? null;
}
/** The link works right now, as far as this browser knows. */
export function isLive(s: Share | null): s is Share {
  return !!s && online(s);
}
/** For the backup file. */
export function allShares(): Share[] {
  return read().filter(online);
}
/** Adds the links from a backup file. What this browser knows about a newer upload stays. */
export function importShares(list: unknown): void {
  if (!Array.isArray(list)) return;
  for (const s of list.filter(isShare).filter(online)) {
    const have = shareFor(s.id);
    if (!have || have.expiresAt < s.expiresAt) remember({ id: s.id, token: s.token, expiresAt: s.expiresAt, version: s.version, ...(s.pin ? { pin: s.pin } : {}) });
  }
}

// ---------------------------------------------------------------- the service

async function call(method: string, path: string, headers: Record<string, string>, body?: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${linkApi()}/letters/${path}`, { method, headers, body, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new LinkError(navigator.onLine === false ? 'offline' : 'service');
  }
  if (res.ok) return res;
  if (res.status === 413) throw new LinkError('size');
  if (res.status === 429) throw new LinkError('limit', Number(res.headers.get('Retry-After')) || 60);
  if (res.status === 404) throw new LinkError('gone');
  if (res.status === 403) {
    const why = (await res.json().catch(() => null)) as { error?: string } | null;
    if (why?.error === 'token') throw new LinkError('denied');
    if (why?.error === 'blocked') throw new LinkError('blocked');
  }
  throw new LinkError('service');
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Nobody knows whether the last upload arrived, so it counts as changed. */
const UNSURE = '?';

/**
 * Encrypts the letter here and uploads it (or replaces the online version; the link stays the same).
 * `newDigits`: the 6 digits to protect it with, null for none. Left out: as it was.
 */
export async function publish(letter: Letter, newDigits?: string | null): Promise<Share> {
  const pin = (newDigits === undefined ? read().find((s) => s.id === letter.id)?.pin : newDigits) ?? undefined;
  const file = await letterFile(letter, pin);
  if (file.content.length > MAX_LINK_BYTES) throw new LinkError('size'); // base64 and JSON: one byte per character
  const first = !read().some(confirmed);
  let known = read().find((s) => s.id === letter.id);
  if (!known) {
    // Kept before the upload: if the answer gets lost, the next try still has the right token.
    known = { id: letter.id, token: newToken(), expiresAt: '', version: '' };
    remember(known);
  }
  const hash = file.name.replace(/\.json$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Delete-Token': known.token };
  if (pin) headers['X-Pin-Proof'] = await pinProof(letter.id, pin);
  const res = await call('PUT', hash, headers, file.content).catch((err) => {
    // The answer may have got lost after the digits changed. Updating again makes them right.
    if (confirmed(known) && known.pin !== pin && err instanceof LinkError && (err.kind === 'service' || err.kind === 'offline')) remember({ ...known, version: UNSURE });
    throw err;
  });
  const answer = (await res.json().catch(() => null)) as { expiresAt?: unknown } | null;
  if (typeof answer?.expiresAt !== 'string') throw new LinkError('service');
  const share: Share = { id: letter.id, token: known.token, expiresAt: answer.expiresAt, version: letter.updatedAt, ...(pin ? { pin } : {}) };
  remember(share);
  // Without this, browsers may throw the token away when space gets short.
  if (first) void navigator.storage?.persist?.().catch(() => {});
  return share;
}

/** Deletes the online copy. */
export async function unpublish(id: string): Promise<void> {
  const share = read().find((s) => s.id === id);
  if (!share) return;
  await deleteOnline(await fileNameFor(id), share.token).catch((err) => {
    if (!(err instanceof LinkError && err.kind === 'gone')) throw err; // gone: nothing left to delete
  });
  forget(id);
}

/** Deletes an online copy by its file name, also from another browser (see src/write/delete-link.ts). */
export async function deleteOnline(hash: string, token: string): Promise<void> {
  await call('DELETE', hash, { 'X-Delete-Token': token });
  // If it was made in this browser, it no longer has a link.
  write(read().filter((s) => s.token !== token));
}

/** A link that can only delete the online copy. The code isn't in it, so it opens nothing. */
export async function deleteLink(share: Share): Promise<string> {
  return `${rootUrl('write/')}#delete=${await fileNameFor(share.id)}.${share.token}`;
}

export interface Report {
  reason: 'illegal' | 'harassment' | 'privacy' | 'spam' | 'other';
  message?: string;
  /** The whole link, only if the reader chose to include it: with it the letter can be read. */
  link?: string;
}
export async function sendReport(code: string, report: Report): Promise<void> {
  await call('POST', `${await fileNameFor(code)}/report`, { 'Content-Type': 'application/json' }, JSON.stringify(report));
}
