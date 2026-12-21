import { getStroke } from 'perfect-freehand';
import { CANVAS_W } from './config';
import { PENS } from './pens';
import type { Stroke } from './types';

/** Apple Pencil pressure sits mostly around 0.2–0.5; lift it a little so lines aren't too thin. */
function mapPressure(p: number): number {
  return Math.min(1, Math.max(0.05, Math.pow(p, 0.75)));
}

/** Draws the first `count` points of a stroke in logical coordinates (ctx must already be scaled). */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  count = stroke.points.length,
  complete = true,
): void {
  const n = Math.min(count, stroke.points.length);
  if (n === 0) return;
  const input: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, , p] = stroke.points[i];
    input[i] = [x, y, mapPressure(p)];
  }
  const outline = getStroke(input, {
    ...PENS[stroke.pen].opts,
    size: stroke.size,
    simulatePressure: false,
    last: complete,
  });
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

/** Biggest canvas iOS Safari reliably handles, in device pixels. */
const MAX_PIXELS = 14_000_000;

/**
 * A canvas showing one surface, with an offscreen "baked" layer for finished strokes.
 * Each frame blits the baked layer and draws at most one live stroke on top.
 */
export class SurfaceCanvas {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private baked = document.createElement('canvas');
  private bctx: CanvasRenderingContext2D;
  /** device px per logical unit */
  private k = 1;
  h = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bctx = this.baked.getContext('2d')!;
  }

  /** Size to a CSS width; height follows from the surface's logical height. */
  resize(cssW: number, h: number): void {
    this.h = h;
    let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    let k = (cssW / CANVAS_W) * dpr;
    while (CANVAS_W * k * h * k > MAX_PIXELS) k *= 0.9;
    this.k = k;
    const pw = Math.round(CANVAS_W * k);
    const ph = Math.round(h * k);
    for (const c of [this.canvas, this.baked]) {
      c.width = pw;
      c.height = ph;
    }
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${(cssW * h) / CANVAS_W}px`;
  }

  clearBaked(): void {
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.clearRect(0, 0, this.baked.width, this.baked.height);
  }

  bake(stroke: Stroke): void {
    this.bctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    drawStroke(this.bctx, stroke);
  }

  bakeAll(strokes: Stroke[]): void {
    this.clearBaked();
    for (const s of strokes) this.bake(s);
  }

  frame(live?: Stroke, count?: number, complete = false): void {
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.baked, 0, 0);
    if (live) {
      ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
      drawStroke(ctx, live, count, complete);
    }
  }
}
