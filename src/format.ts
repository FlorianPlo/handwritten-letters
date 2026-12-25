/**
 * Portrait or landscape. A card is always CANVAS_W units wide, so pens, text and guide lines have the
 * same size in both formats; only the page height differs. Letters without a format are portrait.
 */
import { CANVAS_W, EXTEND_H, MAX_H, PAGE_H } from './config';
import type { CardFormat, Item, Surface, SurfaceKind } from './types';

export const FORMATS: readonly CardFormat[] = ['portrait', 'landscape'];

/** Height of the front, and of an empty back. */
export const PAGE_HEIGHTS: Record<CardFormat, number> = { portrait: PAGE_H, landscape: PAGE_H / 2 };

export function formatOf(l: { format?: unknown }): CardFormat {
  return l.format === 'landscape' ? 'landscape' : 'portrait';
}

export function pageH(format: CardFormat): number {
  return PAGE_HEIGHTS[format];
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Measuring text needs a canvas, so the caller passes it in (`itemBox` in render.ts). */
export type BoxOf = (item: Item) => Box;

/** Distance kept to the edge when writing on the front has to move. */
const EDGE = 40;

function contentBox(items: Item[], boxOf: BoxOf): Box | null {
  if (!items.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) {
    const b = boxOf(it);
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Same factor in both directions, so nothing is ever stretched. Timing and pressure stay as they were. */
function transform(it: Item, s: number, dx: number, dy: number): Item {
  if (it.kind === 'stroke')
    return { ...it, size: s === 1 ? it.size : it.size * s, points: it.points.map(([x, y, t, p]) => [r1(x * s + dx), r1(y * s + dy), t, p]) };
  const at = { x: r1(it.x * s + dx), y: r1(it.y * s + dy) };
  if (it.kind === 'text') return { ...it, ...at, w: it.w * s, size: it.size * s };
  return { ...it, ...at, w: it.w * s, h: it.h * s };
}

/**
 * A surface in another format, as a new object.
 *  - Back: nothing moves. The page gets as many extra parts as the writing needs.
 *  - Front: it's a single page, so the writing moves as one block to the same relative height,
 *    and gets smaller only if it's too tall for the new page.
 */
export function convertSurface(s: Surface, side: SurfaceKind, to: CardFormat, boxOf: BoxOf): Surface {
  const h = pageH(to);
  const box = contentBox(s.items, boxOf);
  if (side === 'back') {
    let need = h;
    while (box && need < box.y + box.h && need < MAX_H) need += EXTEND_H;
    return { ...s, h: need };
  }
  if (!box || s.h === h) return { ...s, h };
  const scale = Math.min(1, (h - 2 * EDGE) / box.h);
  const newH = box.h * scale;
  const mid = ((box.y + box.h / 2) / s.h) * h;
  const top = Math.min(h - EDGE - newH, Math.max(EDGE, mid - newH / 2));
  const cx = box.x + box.w / 2;
  // Shrinks around its own middle, so a centred name stays centred.
  const dx = cx - cx * scale;
  return { ...s, h, items: s.items.map((it) => transform(it, scale, dx, top - box.y * scale)) };
}

/** Whether changing the format moves or shrinks anything the writer did (then the write page asks first). */
export function formatMovesFront(front: Surface, to: CardFormat): boolean {
  return front.items.length > 0 && front.h !== pageH(to);
}

/** Width of the card on the letter page in CSS px. Landscape also has to fit a phone held sideways. */
export function cardWidth(format: CardFormat, viewW: number, viewH: number, gutter: number, maxPortrait: number, maxLandscape: number): number {
  const room = viewW - 2 * gutter;
  if (format === 'portrait') return Math.min(room, maxPortrait);
  const byHeight = ((viewH - 72) * CANVAS_W) / pageH('landscape');
  return Math.min(room, maxLandscape, Math.max(300, byHeight));
}
