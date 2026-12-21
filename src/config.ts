/** Logical canvas width. All points are stored in these units, so replay is resolution-independent. */
export const CANVAS_W = 1000;
/** Card height (A4 ratio). On a phone the card is ~360 px wide, so one line of 100 units is ~36 px. */
export const PAGE_H = 1414;
/** How much "Mehr Platz" adds to the back side. */
export const EXTEND_H = 707;
export const MAX_H = PAGE_H * 3;

/** Writing guides (only shown while writing, never to the recipient). */
export const GUIDES = { marginX: 80, top: 150, line: 100 };

export const PAPER = '#fcfaf4';
export const INKS = [
  { id: 'blau', color: '#1b2a4a' },
  { id: 'schwarz', color: '#1d1d1f' },
  { id: 'rot', color: '#a3312b' },
  { id: 'gruen', color: '#2e5b3c' },
  { id: 'gold', color: '#a8873a' },
] as const;
export const DEFAULT_INK = INKS[0].color;

export interface ReplayConfig {
  /** Pauses between strokes are cut down to at most this. */
  pauseCapMs: number;
  /** Preferred speed-up over the (pause-capped) writing time. */
  speedUp: number;
  /** The result is kept inside [minMs, maxMs], but never slower than real time. */
  minMs: number;
  maxMs: number;
  /** The first moments start slower so the writing doesn't begin abruptly. */
  easeInMs: number;
}

export const BACK_REPLAY: ReplayConfig = {
  pauseCapMs: 250,
  speedUp: 3.5,
  minMs: 15_000,
  maxMs: 45_000,
  easeInMs: 1000,
};

export const FRONT_REPLAY: ReplayConfig = {
  pauseCapMs: 200,
  speedUp: 3,
  minMs: 0,
  maxMs: 5_000,
  easeInMs: 600,
};
