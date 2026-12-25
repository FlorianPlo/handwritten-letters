import type { ReplayConfig } from './config';
import { textBox, type SurfaceCanvas } from './render';
import { buildTimeline, type Timeline } from './timeline';
import { easeIn } from './timeline';
import type { Item } from './types';

/** Replays items progressively (point by point, letter by letter) on a SurfaceCanvas. */
export class Player {
  readonly timeline: Timeline;
  private raf = 0;
  private startAt = 0;
  private idx = 0;
  private lastAmount = -1;
  onEnd?: () => void;
  /** Logical y of what's being written right now (for auto-scrolling). */
  onPen?: (y: number) => void;

  constructor(
    private sc: SurfaceCanvas,
    private items: Item[],
    private cfg: ReplayConfig,
  ) {
    this.timeline = buildTimeline(items, cfg);
  }

  play(): void {
    this.stop();
    this.sc.clearBaked();
    this.sc.frame();
    this.idx = 0;
    this.lastAmount = -1;
    this.startAt = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  skip(): void {
    this.stop();
    this.sc.bakeAll(this.items);
    this.sc.frame();
    this.idx = this.items.length;
    this.onEnd?.();
  }

  /** Draws the current state again, after the canvas got a new size. */
  refresh(): void {
    this.sc.bakeAll(this.items.slice(0, this.idx));
    this.lastAmount = -1;
    if (!this.playing) this.sc.frame();
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get playing(): boolean {
    return this.raf !== 0;
  }

  private tick = (now: number): void => {
    const v = easeIn(now - this.startAt, this.cfg.easeInMs);
    const tl = this.timeline.items;
    let changed = false;

    while (this.idx < tl.length) {
      const ti = tl[this.idx];
      if (v < ti.start + (ti.times.at(-1) ?? 0)) break;
      this.sc.bake(this.items[this.idx]);
      this.idx++;
      this.lastAmount = -1;
      changed = true;
    }

    if (this.idx >= tl.length) {
      this.sc.frame();
      this.raf = 0;
      this.onEnd?.();
      return;
    }

    const item = this.items[this.idx];
    const ti = tl[this.idx];
    const local = v - ti.start;
    let amount = 0;
    if (local >= 0) {
      if (item.kind === 'image') {
        const end = ti.times.at(-1) || 1;
        amount = Math.round(Math.min(1, local / end) * 50) / 50;
      } else {
        let lo = 0;
        let hi = ti.times.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (ti.times[mid] <= local) lo = mid + 1;
          else hi = mid;
        }
        amount = Math.max(1, lo);
      }
    }
    if (changed || amount !== this.lastAmount) {
      this.lastAmount = amount;
      this.sc.frame(amount ? item : undefined, amount);
      if (amount) this.onPen?.(penY(item, amount));
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}

function penY(item: Item, amount: number): number {
  if (item.kind === 'stroke') return item.points[Math.min(amount, item.points.length) - 1][1];
  if (item.kind === 'text') {
    const b = textBox(item);
    return b.y + b.h * Math.min(1, amount / Math.max(1, item.text.length));
  }
  return item.y + item.h / 2;
}
