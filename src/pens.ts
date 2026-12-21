import type { StrokeOptions } from 'perfect-freehand';
import type { PenId } from './types';
import { S } from './strings';

export interface PenDef {
  label: string;
  size: number;
  opts: StrokeOptions;
}

export const PENS: Record<PenId, PenDef> = {
  fueller: {
    label: S.pens.fueller,
    size: 7,
    opts: { thinning: 0.55, smoothing: 0.5, streamline: 0.45 },
  },
  fineliner: {
    label: S.pens.fineliner,
    size: 4.5,
    opts: { thinning: 0.12, smoothing: 0.6, streamline: 0.5 },
  },
  pinsel: {
    label: S.pens.pinsel,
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
] as const;
