/**
 * Card fronts made from old artworks. Sources and licences: CREDITS.md.
 * Files are src/cards/<id>-<format>.webp plus a small -thumb.webp for the design list.
 */
import { files } from './card-files';
import type { CardFormat } from './types';

/** Address of the picture, or undefined if this artwork isn't available in that format. */
export function artUrl(id: string, format: CardFormat, thumb = false): string | undefined {
  return files[artKey(id, format, thumb)];
}
export const artKey = (id: string, format: CardFormat, thumb = false) => `./cards/${id}-${format}${thumb ? '-thumb' : ''}.webp`;

const DARK = '#1b2a4a';
const LIGHT = '#fdf6e3';

/** `ink` is the colour that reads best where the picture is calm. */
export const ART = [
  { id: 'hearts', group: 'love', ink: LIGHT, dark: true },
  { id: 'rose', group: 'love', ink: LIGHT, dark: true },
  { id: 'butterflies', group: 'birthday', ink: DARK, dark: false },
  { id: 'bouquet', group: 'birthday', ink: DARK, dark: false },
  { id: 'slice', group: 'birthday', ink: LIGHT, dark: true },
  { id: 'peonies', group: 'wedding', ink: DARK, dark: false },
  { id: 'plum', group: 'wedding', ink: DARK, dark: false },
  { id: 'puppies', group: 'wedding', ink: DARK, dark: false },
  { id: 'wisteria', group: 'thinking', ink: DARK, dark: false },
  { id: 'wave', group: 'thinking', ink: DARK, dark: false },
  { id: 'road', group: 'thinking', ink: LIGHT, dark: true },
  { id: 'sparrow', group: 'winter', ink: DARK, dark: false },
] as const;
