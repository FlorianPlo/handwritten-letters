/** One sampled pen position: logical x/y (canvas is 1000 wide), ms on the surface clock, pressure 0..1. */
export type Point = [x: number, y: number, t: number, p: number];

export type PenId = 'fueller' | 'fineliner' | 'pinsel';

export interface Stroke {
  pen: PenId;
  size: number;
  color: string;
  points: Point[];
}

export interface Surface {
  /** Logical height; width is always CANVAS_W. */
  h: number;
  strokes: Stroke[];
}

export type SurfaceKind = 'front' | 'back';

/** What the editor sends to the server. */
export interface LetterInput {
  name: string;
  slug: string;
  w: number;
  front: Surface;
  back: Surface;
  photo: string | null;
  frontPhoto: string | null;
  intro: boolean;
}

/** What the server stores and returns. */
export interface Letter extends LetterInput {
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
