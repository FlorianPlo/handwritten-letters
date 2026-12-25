import type { FontId } from './types';

/** Logical canvas width. All positions are stored in these units, so everything is resolution-independent. */
export const CANVAS_W = 1000;
/** Card height (A4 ratio). On a phone the card is ~340 px wide, so 100 units ≈ 34 px. */
export const PAGE_H = 1414;
/** How much "+ Space" adds to the back side. */
export const EXTEND_H = 707;
export const MAX_H = PAGE_H * 3;

/** Writing guides (only shown while writing, never to the recipient). */
export const GUIDES = { marginX: 60, top: 110, line: 72 };

/** Same outer spacing on every page and every screen size (CSS px). */
export const PAGE_GUTTER = 16;
export const CARD_MAX_W = 520;
export const CARD_MAX_W_LANDSCAPE = 760;
export const SHEET_MAX_W = 860;

export const PAPER = '#fcfaf4';
export const INKS = [
  { id: 'navy', color: '#1b2a4a' },
  { id: 'black', color: '#1d1d1f' },
  { id: 'blue', color: '#2f5fa8' },
  { id: 'red', color: '#a3312b' },
  { id: 'green', color: '#2e5b3c' },
  { id: 'gold', color: '#a8873a' },
  { id: 'lightGold', color: '#e7c873' },
  { id: 'snow', color: '#fdf6e3' },
] as const;
export const DEFAULT_INK = INKS[0].color;

export const FONTS: Record<FontId, { css: string }> = {
  hand: { css: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive' },
  serif: { css: 'Georgia, "Times New Roman", serif' },
  sans: { css: 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif' },
  typewriter: { css: '"American Typewriter", "Courier New", monospace' },
};
export const TEXT_SIZES = [
  { label: 'S', size: 34 },
  { label: 'M', size: 46 },
  { label: 'L', size: 64 },
  { label: 'XL', size: 96 },
] as const;
export const TEXT_LINE = 1.4;

/** Eraser radius in logical units. */
export const ERASER_SIZES = [
  { label: 'S', r: 10 },
  { label: 'M', r: 24 },
  { label: 'L', r: 50 },
] as const;

export interface ReplayConfig {
  /** Pauses between items are cut down to at most this. */
  pauseCapMs: number;
  /** Pauses between typed characters are cut down to at most this. */
  typingGapCapMs: number;
  /** Preferred speed-up over the (pause-capped) writing time. */
  speedUp: number;
  /** The result is kept inside [minMs, maxMs], but never slower than real time. */
  minMs: number;
  maxMs: number;
  /** The first moments start slower so the writing doesn't begin abruptly. */
  easeInMs: number;
  /** How long an image takes to fade in (before scaling). */
  imageFadeMs: number;
}

export const BACK_REPLAY: ReplayConfig = {
  pauseCapMs: 250,
  typingGapCapMs: 350,
  speedUp: 6,
  minMs: 20_000,
  maxMs: 30_000,
  easeInMs: 1000,
  imageFadeMs: 600,
};

export const FRONT_REPLAY: ReplayConfig = {
  ...BACK_REPLAY,
  speedUp: 3,
  minMs: 0,
  maxMs: 5_000,
  easeInMs: 600,
};
