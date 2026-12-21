import type { ReplayConfig } from './config';
import type { Stroke } from './types';

export interface TimedStroke {
  /** Playback start of the stroke, ms. */
  start: number;
  /** Playback time of each point relative to `start`, ms (non-decreasing). */
  times: number[];
}

export interface Timeline {
  strokes: TimedStroke[];
  /** Playback length without the ease-in, ms. */
  duration: number;
  /** How long the writing actually took (first to last point), ms. */
  original: number;
}

/**
 * Within a stroke the real relative timing is kept. Pauses between strokes are capped,
 * then everything is scaled so the whole thing lands in [minMs, maxMs] (never slower than real).
 */
export function buildTimeline(strokes: Stroke[], cfg: ReplayConfig): Timeline {
  const out: TimedStroke[] = [];
  let cursor = 0;
  let prevEnd: number | null = null;
  for (const s of strokes) {
    if (s.points.length === 0) {
      out.push({ start: cursor, times: [] });
      continue;
    }
    const t0 = s.points[0][2];
    const gap = prevEnd === null ? 0 : Math.min(Math.max(t0 - prevEnd, 0), cfg.pauseCapMs);
    const start = cursor + gap;
    const times: number[] = [];
    let last = 0;
    for (const p of s.points) {
      last = Math.max(last, p[2] - t0);
      times.push(last);
    }
    out.push({ start, times });
    cursor = start + last;
    prevEnd = s.points[s.points.length - 1][2];
  }

  const natural = cursor;
  const nonEmpty = strokes.filter((s) => s.points.length);
  const original = nonEmpty.length
    ? nonEmpty[nonEmpty.length - 1].points.at(-1)![2] - nonEmpty[0].points[0][2]
    : 0;

  let duration = Math.min(Math.max(natural / cfg.speedUp, cfg.minMs), cfg.maxMs);
  duration = Math.min(duration, natural);
  const k = natural > 0 ? duration / natural : 1;
  for (const ts of out) {
    ts.start *= k;
    for (let i = 0; i < ts.times.length; i++) ts.times[i] *= k;
  }
  return { strokes: out, duration, original };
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

/** Total wall-clock length including the ease-in. */
export function playbackLength(tl: Timeline, easeMs: number): number {
  const eased = 0.65 * easeMs;
  return tl.duration <= eased ? tl.duration : tl.duration + 0.35 * easeMs;
}
