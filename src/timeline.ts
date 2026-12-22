import type { ReplayConfig } from './config';
import type { Item } from './types';

export interface TimedItem {
  /** Playback start of the item, ms. */
  start: number;
  /** Playback time of each step relative to `start`, ms (non-decreasing). */
  times: number[];
}

export interface Timeline {
  items: TimedItem[];
  /** Playback length without the ease-in, ms. */
  duration: number;
  /** How long the writing actually took (first to last step), ms. */
  original: number;
}

/** Raw surface-clock times of an item's steps (points, characters, or image fade). */
export function itemTimes(item: Item, cfg: ReplayConfig): number[] {
  if (item.kind === 'stroke') return item.points.map((p) => p[2]);
  if (item.kind === 'text') return item.times;
  return [item.t, item.t + cfg.imageFadeMs];
}

/**
 * Inside a stroke the real relative timing is kept; typing gaps and pauses between items
 * are capped; then everything is scaled so the whole replay lands in [minMs, maxMs]
 * (never slower than real time).
 */
export function buildTimeline(items: Item[], cfg: ReplayConfig): Timeline {
  const out: TimedItem[] = [];
  let cursor = 0;
  let prevEnd: number | null = null;
  let first = Infinity;
  let last = -Infinity;

  for (const item of items) {
    const raw = itemTimes(item, cfg);
    if (raw.length === 0) {
      out.push({ start: cursor, times: [] });
      continue;
    }
    first = Math.min(first, raw[0]);
    last = Math.max(last, raw[raw.length - 1]);
    const t0 = raw[0];
    const gap = prevEnd === null ? 0 : Math.min(Math.max(t0 - prevEnd, 0), cfg.pauseCapMs);
    const start = cursor + gap;
    const times: number[] = [0];
    for (let i = 1; i < raw.length; i++) {
      let d = Math.max(0, raw[i] - raw[i - 1]);
      if (item.kind === 'text') d = Math.min(d, cfg.typingGapCapMs);
      times.push(times[i - 1] + d);
    }
    out.push({ start, times });
    cursor = start + times[times.length - 1];
    prevEnd = raw[raw.length - 1];
  }

  const natural = cursor;
  let duration = Math.min(Math.max(natural / cfg.speedUp, cfg.minMs), cfg.maxMs);
  duration = Math.min(duration, natural);
  const k = natural > 0 ? duration / natural : 1;
  for (const ti of out) {
    ti.start *= k;
    for (let i = 0; i < ti.times.length; i++) ti.times[i] *= k;
  }
  return { items: out, duration, original: Number.isFinite(first) ? last - first : 0 };
}

/**
 * Maps wall-clock playback time to timeline time. Speed ramps from 30 % to 100 %
 * over the first `easeMs`, so the first stroke doesn't start abruptly.
 */
export function easeIn(tau: number, easeMs: number): number {
  if (easeMs <= 0) return tau;
  if (tau < easeMs) return 0.3 * tau + (0.35 * tau * tau) / easeMs;
  return 0.65 * easeMs + (tau - easeMs);
}
