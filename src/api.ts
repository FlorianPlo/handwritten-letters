import type { Letter, LetterInput, LetterMeta } from './types';
import type { Draft } from './write/drafts';
import { SITE } from './site.config';

const PW_KEY = 'thanks-2026-admin';

export const auth = {
  get: () => localStorage.getItem(PW_KEY),
  set: (pw: string) => localStorage.setItem(PW_KEY, pw),
  clear: () => localStorage.removeItem(PW_KEY),
};

export class AuthError extends Error {}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/danke/api/admin/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${auth.get() ?? ''}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new AuthError('unauthorized');
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  list: () => call<LetterMeta[]>('GET', 'letters'),
  get: (id: string) => call<Letter>('GET', `letters/${id}`),
  create: (l: LetterInput) => call<{ id: string }>('POST', 'letters', l),
  update: (id: string, l: LetterInput) => call<{ id: string }>('PUT', `letters/${id}`, l),
  remove: (id: string) => call<{ ok: true }>('DELETE', `letters/${id}`),
  listDrafts: () => call<Draft[]>('GET', 'drafts'),
  getDraft: (slug: string) => call<Draft>('GET', `drafts/${slug}`),
  putDraft: (d: Draft) => call<{ ok: true }>('PUT', `drafts/${d.slug}`, d),
  removeDraft: (slug: string) => call<{ ok: true }>('DELETE', `drafts/${slug}`),
};

/** Where friends open their letter. The code never changes, whatever the page behind it looks like. */
export function letterUrl(id: string): string {
  return `${SITE.publicOrigin || location.origin}/l/${id}`;
}

/** The same letter on the server you're talking to right now (for testing before it's published). */
export function localLetterUrl(id: string): string {
  return `${location.origin}/l/${id}`;
}

/** Works on plain http too (the iPad talks to the dev server over the LAN). */
export async function copyText(text: string): Promise<boolean> {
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
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}
