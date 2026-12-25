import { getStroke } from 'perfect-freehand';
import { CANVAS_W, FONTS, TEXT_LINE } from './config';
import { PENS } from './pens';
import type { ImageItem, Item, StrokeItem, TextItem } from './types';

/** Apple Pencil pressure sits mostly around 0.2–0.5; lift it a little so lines aren't too thin. */
function mapPressure(p: number): number {
  return Math.min(1, Math.max(0.05, Math.pow(p, 0.75)));
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: StrokeItem, count = stroke.points.length, complete = true): void {
  const n = Math.min(count, stroke.points.length);
  if (n === 0) return;
  const input: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, , p] = stroke.points[i];
    input[i] = [x, y, mapPressure(p)];
  }
  const outline = getStroke(input, { ...PENS[stroke.pen].opts, size: stroke.size, simulatePressure: false, last: complete });
  if (outline.length < 2) return;
  ctx.fillStyle = stroke.color;
  ctx.beginPath();
  ctx.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------- text

/** Shared context for measuring text. measureText ignores transforms, so sizes are in logical units. */
const measureCtx = document.createElement('canvas').getContext('2d')!;

export function fontCss(item: Pick<TextItem, 'size' | 'font'>): string {
  return `${item.size}px ${FONTS[item.font].css}`;
}

export interface TextLine {
  text: string;
  start: number;
}

/** Greedy word wrap that keeps track of character offsets (for typing replay). */
export function layoutText(item: TextItem): TextLine[] {
  measureCtx.font = fontCss(item);
  const lines: TextLine[] = [];
  let idx = 0;
  for (const para of item.text.split('\n')) {
    let line = '';
    let lineStart = idx;
    for (const w of para.split(/(\s+)/)) {
      if (!w) continue;
      if (line && !/^\s+$/.test(w) && measureCtx.measureText(line + w).width > item.w) {
        lines.push({ text: line, start: lineStart });
        lineStart += line.length;
        line = w;
      } else line += w;
    }
    lines.push({ text: line, start: lineStart });
    idx += para.length + 1;
  }
  return lines;
}

/** Baseline offset of the first line, matching how a <textarea> with the same line-height lays it out. */
export function firstBaseline(item: Pick<TextItem, 'size' | 'font'>): number {
  measureCtx.font = fontCss(item);
  const m = measureCtx.measureText('Hg');
  const asc = m.fontBoundingBoxAscent || item.size * 0.8;
  const desc = m.fontBoundingBoxDescent || item.size * 0.2;
  return (item.size * TEXT_LINE - (asc + desc)) / 2 + asc;
}

export function textBox(item: TextItem): { x: number; y: number; w: number; h: number } {
  return { x: item.x, y: item.y, w: item.w, h: Math.max(1, layoutText(item).length) * item.size * TEXT_LINE };
}

/** Box around any item, in logical units. */
export function itemBox(it: Item): { x: number; y: number; w: number; h: number } {
  if (it.kind === 'text') return textBox(it);
  if (it.kind === 'image') return { x: it.x, y: it.y, w: it.w, h: it.h };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of it.points) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const pad = it.size / 2;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + it.size, h: y1 - y0 + it.size };
}

/** Box of every visible character, for rubbing out single letters. */
export function charBoxes(item: TextItem): { i: number; x: number; y: number; w: number; h: number }[] {
  const lines = layoutText(item);
  measureCtx.font = fontCss(item);
  const lh = item.size * TEXT_LINE;
  const out: { i: number; x: number; y: number; w: number; h: number }[] = [];
  lines.forEach((ln, li) => {
    let prev = 0;
    for (let j = 0; j < ln.text.length; j++) {
      const end = measureCtx.measureText(ln.text.slice(0, j + 1)).width;
      out.push({ i: ln.start + j, x: item.x + prev, y: item.y + li * lh, w: end - prev, h: lh });
      prev = end;
    }
  });
  return out;
}

export function drawText(ctx: CanvasRenderingContext2D, item: TextItem, chars = item.text.length): void {
  ctx.font = fontCss(item);
  ctx.fillStyle = item.color;
  ctx.textBaseline = 'alphabetic';
  const lh = item.size * TEXT_LINE;
  const base = firstBaseline(item);
  layoutText(item).forEach((ln, i) => {
    const n = Math.min(ln.text.length, chars - ln.start);
    if (n > 0) ctx.fillText(ln.text.slice(0, n), item.x, item.y + base + i * lh);
  });
}

// ---------------------------------------------------------------- images

const images = new Map<string, HTMLImageElement>();
/** While an image is being rubbed out, it's drawn from a working canvas instead of its src. */
const liveImages = new WeakMap<object, HTMLCanvasElement>();

export function setLiveImage(item: ImageItem, canvas: HTMLCanvasElement | null): void {
  if (canvas) liveImages.set(item, canvas);
  else liveImages.delete(item);
}

export function imageFor(src: string): HTMLImageElement {
  let im = images.get(src);
  if (!im) {
    im = new Image();
    im.src = src;
    images.set(src, im);
  }
  return im;
}

export async function preloadImages(items: Item[]): Promise<void> {
  await Promise.all(
    items
      .filter((i): i is ImageItem => i.kind === 'image')
      .map((i) => {
        const im = imageFor(i.src);
        return im.complete && im.naturalWidth ? undefined : im.decode().catch(() => {});
      }),
  );
}

export function drawImageItem(ctx: CanvasRenderingContext2D, item: ImageItem, alpha = 1): void {
  const live = liveImages.get(item);
  const im = live ?? imageFor(item.src);
  if (!live && (!(im as HTMLImageElement).complete || !(im as HTMLImageElement).naturalWidth)) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(im, item.x, item.y, item.w, item.h);
  ctx.restore();
}

/**
 * Draws an item fully, or partly: `amount` is the number of points (stroke),
 * characters (text) or the opacity (image).
 */
export function drawItem(ctx: CanvasRenderingContext2D, item: Item, amount?: number): void {
  if (item.kind === 'stroke') drawStroke(ctx, item, amount ?? item.points.length, amount === undefined);
  else if (item.kind === 'text') drawText(ctx, item, amount);
  else drawImageItem(ctx, item, amount ?? 1);
}

// ---------------------------------------------------------------- canvas

/** Biggest canvas iOS Safari reliably handles, in device pixels. */
const MAX_PIXELS = 14_000_000;

/**
 * A canvas showing one surface, with an offscreen "baked" layer for finished items.
 * Each frame blits the baked layer and draws at most one live item on top.
 */
export class SurfaceCanvas {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private baked = document.createElement('canvas');
  private bctx: CanvasRenderingContext2D;
  /** device px per logical unit */
  private k = 1;
  h = 0;
  cssW = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bctx = this.baked.getContext('2d')!;
  }

  resize(cssW: number, h: number): void {
    this.h = h;
    this.cssW = cssW;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    let k = (cssW / CANVAS_W) * dpr;
    while (CANVAS_W * k * h * k > MAX_PIXELS) k *= 0.9;
    this.k = k;
    for (const c of [this.canvas, this.baked]) {
      c.width = Math.round(CANVAS_W * k);
      c.height = Math.round(h * k);
    }
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${(cssW * h) / CANVAS_W}px`;
  }

  clearBaked(): void {
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.clearRect(0, 0, this.baked.width, this.baked.height);
  }

  bake(item: Item): void {
    this.bctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    drawItem(this.bctx, item);
  }

  bakeAll(items: Item[]): void {
    this.clearBaked();
    for (const it of items) this.bake(it);
  }

  frame(live?: Item, amount?: number): void {
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.baked, 0, 0);
    if (live) {
      ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
      drawItem(ctx, live, amount);
    }
  }
}
