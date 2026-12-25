/** One sampled pen position: logical x/y (canvas is 1000 wide), ms on the surface clock, pressure 0..1. */
export type Point = [x: number, y: number, t: number, p: number];

export type PenId = 'fountain' | 'fineliner' | 'brush';
export type FontId = 'hand' | 'serif' | 'sans' | 'typewriter';

export interface StrokeItem {
  kind: 'stroke';
  pen: PenId;
  size: number;
  color: string;
  points: Point[];
}

export interface TextItem {
  kind: 'text';
  x: number;
  y: number;
  /** Wrap width in logical units. */
  w: number;
  font: FontId;
  size: number;
  color: string;
  text: string;
  /** When each character was typed (surface clock), same length as text. */
  times: number[];
}

export interface ImageItem {
  kind: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  /** data: URL, so a letter is one self-contained file. */
  src: string;
  /** When it was added (surface clock). */
  t: number;
}

export type Item = StrokeItem | TextItem | ImageItem;

/** The pieces of a molten front: the photo that melts, the figure in front, and the map of outlines that glow. */
export type MoltenPart = 'melt' | 'figure' | 'field';

/** Where a picture lies in a flowing front: one of the two streams of photos, or a cut-out drifting past in front. */
export type FlowPart = 'upper' | 'lower' | 'front';

/** The pieces of a painted beach: the water, the sand below it, the people sitting and standing there, the one in the water, and the map of waterline and foam. */
export type ShorePart = 'sea' | 'sand' | 'figure' | 'pair' | 'swimmer' | 'field';

/** Ways a cut-out on the front can move. */
export type Motion = 'sway' | 'bob' | 'box' | 'headbang' | 'drive' | 'beat' | 'peek' | 'star' | 'swell' | 'spin' | 'fuse' | 'walk' | 'selfie' | 'hang' | 'groove' | 'pour' | MoltenPart | FlowPart | ShorePart;

/** What drifts through the lower, cold half of an animated front; `dance` puts dancers on it (see dance.ts); `molten`, `flow` and `shore` are fronts of their own (see molten.ts, flow.ts, shore.ts). */
export type Flair = 'snow' | 'bubbles' | 'dance' | 'molten' | 'flow' | 'shore';

/** A cut-out lying on the front photo that moves on its own. Box in logical card units. */
export interface CardLayer {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  motion: Motion;
}

export interface Surface {
  /** Logical height; width is always CANVAS_W. */
  h: number;
  /** Drawn in this order; the replay follows it. */
  items: Item[];
  /** Card design behind the surface. */
  preset?: string | null;
  /** A photo filling the whole surface instead of a design (data: URL). */
  background?: string | null;
  /** Moving cut-outs on top of `background`; they belong to that photo and go when it's replaced. */
  layers?: CardLayer[] | null;
  flair?: Flair | null;
}

export type SurfaceKind = 'front' | 'back';

/** Which way round the card is. */
export type CardFormat = 'portrait' | 'landscape';

export interface LetterInput {
  name: string;
  slug: string;
  w: number;
  /** Missing in older letters: portrait. */
  format?: CardFormat;
  front: Surface;
  back: Surface;
  /** Optional photo shown under the letter at the end (data: URL). */
  photo: string | null;
}

export interface Letter extends LetterInput {
  v: 2;
  /** Also the secret code in the link. */
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface LetterMeta {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}
