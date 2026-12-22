import type { StrokeOptions } from 'perfect-freehand';
import type { PenId } from './types';

export const PENS: Record<PenId, { size: number; opts: StrokeOptions }> = {
  fountain: { size: 7, opts: { thinning: 0.55, smoothing: 0.5, streamline: 0.45 } },
  fineliner: { size: 4.5, opts: { thinning: 0.12, smoothing: 0.6, streamline: 0.5 } },
  brush: {
    size: 16,
    opts: {
      thinning: 0.75,
      smoothing: 0.6,
      streamline: 0.4,
      start: { taper: 25, cap: true },
      end: { taper: 35, cap: true },
    },
  },
};

export const SIZES = [
  { label: 'S', mul: 0.7 },
  { label: 'M', mul: 1 },
  { label: 'L', mul: 1.5 },
  { label: 'XL', mul: 2.4 },
] as const;
