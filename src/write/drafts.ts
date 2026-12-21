import type { Surface } from '../types';

/** A letter being written, kept in IndexedDB on the iPad so a reload loses nothing. */
export interface Draft {
  slug: string;
  name: string;
  front: Surface;
  back: Surface;
  /** Server id (= code) once saved. */
  savedId: string | null;
  /** True when there are changes since the last server save. */
  dirty: boolean;
  updatedAt: number;
}

const DB = 'thanks-2026';
const STORE = 'drafts';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'slug' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const drafts = {
  all: () => tx<Draft[]>('readonly', (s) => s.getAll()),
  get: (slug: string) => tx<Draft | undefined>('readonly', (s) => s.get(slug)),
  put: (d: Draft) => tx('readwrite', (s) => s.put(d)),
  remove: (slug: string) => tx('readwrite', (s) => s.delete(slug)),
};
