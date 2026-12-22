/** Geometry for the eraser: hit tests and cutting pieces out of strokes and texts. */
import { charBoxes, textBox } from '../render';
import type { ImageItem, Item, Point, StrokeItem, TextItem } from '../types';

type Box = { x: number; y: number; w: number; h: number };

const boxes = new WeakMap<StrokeItem, Box>();
function strokeBox(s: StrokeItem): Box {
  let b = boxes.get(s);
  if (!b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of s.points) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    boxes.set(s, b);
  }
  return b;
}

const near = (b: Box, x: number, y: number, r: number) => x >= b.x - r && x <= b.x + b.w + r && y >= b.y - r && y <= b.y + b.h + r;

function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function strokeHit(s: StrokeItem, x: number, y: number, r: number): boolean {
  const pad = r + s.size * 0.5;
  if (!near(strokeBox(s), x, y, pad)) return false;
  const p = s.points;
  if (p.length === 1) return Math.hypot(p[0][0] - x, p[0][1] - y) < pad;
  for (let i = 1; i < p.length; i++) if (distSeg(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) < pad) return true;
  return false;
}

/** Whether the eraser circle touches the item at all ("whole item" mode). */
export function itemHit(it: Item, x: number, y: number, r: number): boolean {
  if (it.kind === 'stroke') return strokeHit(it, x, y, r);
  const b = it.kind === 'text' ? textBox(it) : it;
  return near(b, x, y, r);
}

const lerp = (a: Point, b: Point, t: number): Point => [
  Math.round((a[0] + (b[0] - a[0]) * t) * 10) / 10,
  Math.round((a[1] + (b[1] - a[1]) * t) * 10) / 10,
  Math.round(a[2] + (b[2] - a[2]) * t),
  Math.round((a[3] + (b[3] - a[3]) * t) * 100) / 100,
];

/**
 * Removes the parts of a stroke inside the eraser. Returns null if it isn't touched,
 * otherwise the remaining pieces (possibly none). Pieces keep their original timing.
 */
export function rubStroke(s: StrokeItem, x: number, y: number, r: number): StrokeItem[] | null {
  const pad = r + s.size * 0.35;
  if (!near(strokeBox(s), x, y, pad)) return null;
  const src = s.points;
  // Add points only on segments that pass through the eraser, so the cut is clean.
  const step = Math.max(1, pad / 3);
  const pts: Point[] = [];
  for (let i = 0; i < src.length; i++) {
    if (i > 0) {
      const a = src[i - 1];
      const b = src[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > step && distSeg(x, y, a[0], a[1], b[0], b[1]) < pad) {
        const n = Math.ceil(d / step);
        for (let k = 1; k < n; k++) pts.push(lerp(a, b, k / n));
      }
    }
    pts.push(src[i]);
  }
  let removed = false;
  const pieces: Point[][] = [[]];
  for (const p of pts) {
    if (Math.hypot(p[0] - x, p[1] - y) < pad) {
      removed = true;
      if (pieces.at(-1)!.length) pieces.push([]);
    } else pieces.at(-1)!.push(p);
  }
  if (!removed) return null;
  return pieces.filter((p) => p.length >= 2).map((points) => ({ ...s, points }));
}

/** Removes the characters the eraser touches. Null if untouched; a text with nothing left becomes null text. */
export function rubText(t: TextItem, x: number, y: number, r: number): TextItem | 'gone' | null {
  if (!near(textBox(t), x, y, r)) return null;
  const hit = new Set<number>();
  for (const b of charBoxes(t)) if (near(b, x, y, r * 0.6)) hit.add(b.i);
  if (!hit.size) return null;
  let text = '';
  const times: number[] = [];
  for (let i = 0; i < t.text.length; i++) {
    if (hit.has(i)) continue;
    text += t.text[i];
    times.push(t.times[i] ?? 0);
  }
  return text.trim() ? { ...t, text, times } : 'gone';
}

/** A canvas copy of an image that the eraser can cut holes into. */
export function imageCanvas(item: ImageItem, img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c;
}

export function rubImage(item: ImageItem, c: HTMLCanvasElement, x: number, y: number, r: number): boolean {
  if (!near(item, x, y, r)) return false;
  const ctx = c.getContext('2d')!;
  const sx = c.width / item.w;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc((x - item.x) * sx, (y - item.y) * (c.height / item.h), r * sx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}
