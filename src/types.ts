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

export interface Surface {
  /** Logical height; width is always CANVAS_W. */
  h: number;
  /** Drawn in this order; the replay follows it. */
  items: Item[];
  /** Card design behind the surface. */
  preset?: string | null;
  /** A photo filling the whole surface instead of a design (data: URL). */
  background?: string | null;
}

export type SurfaceKind = 'front' | 'back';

export interface LetterInput {
  name: string;
  slug: string;
  w: number;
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
