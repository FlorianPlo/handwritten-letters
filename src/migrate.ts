import { PAGE_H } from './config';
import type { CardLayer, Flair, Item, PenId, Surface } from './types';

const OLD_PENS: Record<string, PenId> = { fueller: 'fountain', pinsel: 'brush', fineliner: 'fineliner' };

/** Accepts surfaces from older versions (strokes only, German pen names). */
export function normalizeSurface(s: unknown): Surface {
  const o = (s ?? {}) as { h?: number; items?: Item[]; strokes?: Record<string, unknown>[]; preset?: string | null; background?: string | null; layers?: CardLayer[] | null; flair?: Flair | null };
  let items: Item[] = [];
  if (Array.isArray(o.items)) items = o.items;
  else if (Array.isArray(o.strokes))
    items = o.strokes.map((st) => ({ ...st, kind: 'stroke', pen: OLD_PENS[st.pen as string] ?? 'fountain' }) as Item);
  return { h: typeof o.h === 'number' ? o.h : PAGE_H, items, preset: o.preset ?? null, background: o.background ?? null, layers: o.layers ?? null, flair: o.flair ?? null };
}
