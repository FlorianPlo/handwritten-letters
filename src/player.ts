import type { ReplayConfig } from './config';
import type { SurfaceCanvas } from './render';
import { buildTimeline, easeIn, type Timeline } from './timeline';
import type { Stroke } from './types';

/** Replays strokes progressively, point by point, on a SurfaceCanvas. */
export class Player {
  readonly timeline: Timeline;
  private raf = 0;
  private startAt = 0;
  private idx = 0;
  private lastCount = -1;
  onEnd?: () => void;
  /** Called with the logical position of the pen while writing (for auto-scrolling). */
  onPen?: (x: number, y: number) => void;

  constructor(
    private sc: SurfaceCanvas,
    private strokes: Stroke[],
    private cfg: ReplayConfig,
  ) {
    this.timeline = buildTimeline(strokes, cfg);
  }

  play(): void {
    this.stop();
    this.sc.clearBaked();
    this.sc.frame();
    this.idx = 0;
    this.lastCount = -1;
    this.startAt = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Show everything at once. */
  skip(): void {
    this.stop();
    this.sc.bakeAll(this.strokes);
    this.sc.frame();
    this.idx = this.strokes.length;
    this.onEnd?.();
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
    const tl = this.timeline.strokes;
    let changed = false;

    // Bake every stroke that has finished by now.
    while (this.idx < tl.length) {
      const ts = tl[this.idx];
      const end = ts.start + (ts.times.at(-1) ?? 0);
      if (v < end) break;
      this.sc.bake(this.strokes[this.idx]);
      this.idx++;
      this.lastCount = -1;
      changed = true;
    }

    if (this.idx >= tl.length) {
      this.sc.frame();
      this.raf = 0;
      this.onEnd?.();
      return;
    }

    const ts = tl[this.idx];
    const local = v - ts.start;
    let count = 0;
    if (local >= 0) {
      // binary search: number of points with time <= local
      let lo = 0;
      let hi = ts.times.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ts.times[mid] <= local) lo = mid + 1;
        else hi = mid;
      }
      count = Math.max(1, lo);
    }
    if (changed || count !== this.lastCount) {
      this.lastCount = count;
      const stroke = this.strokes[this.idx];
      this.sc.frame(count ? stroke : undefined, count, false);
      if (count) {
        const pt = stroke.points[count - 1];
        this.onPen?.(pt[0], pt[1]);
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}
