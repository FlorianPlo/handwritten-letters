import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { PAGE_H } from '../src/config';
import { cardWidth, convertSurface, formatMovesFront, formatOf, pageH, type BoxOf } from '../src/format';
import { seal, unseal } from '../src/crypto';
import { normalizeLetter } from '../src/store';
import type { ImageItem, Item, Letter, StrokeItem, Surface } from '../src/types';

const stroke = (pts: [number, number][]): StrokeItem => ({
  kind: 'stroke', pen: 'fountain', size: 8, color: '#1b2a4a', points: pts.map(([x, y], i) => [x, y, i * 10, 0.4]),
});
const image = (x: number, y: number, w: number, h: number): ImageItem => ({ kind: 'image', x, y, w, h, src: '', t: 0 });
const boxOf: BoxOf = (it: Item) => {
  if (it.kind !== 'stroke') return { x: it.x, y: it.y, w: it.w, h: it.kind === 'image' ? it.h : it.size };
  const xs = it.points.map((p) => p[0]);
  const ys = it.points.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const surface = (h: number, items: Item[]): Surface => ({ h, items, preset: null, background: null });

describe('letters from before the format choice', () => {
  it('are portrait, with everything where it was', async () => {
    const demo = JSON.parse(await readFile('examples/demo.json', 'utf8')) as Letter;
    expect('format' in demo).toBe(false);
    const l = normalizeLetter(structuredClone(demo));
    expect(formatOf(l)).toBe('portrait');
    expect(l.front.items).toEqual(demo.front.items);
    expect(l.back.items).toEqual(demo.back.items);
    expect(l.back.h).toBe(PAGE_H);
  });
  it('from the first version (German pens, strokes only) still open', () => {
    const old = {
      name: 'Test', slug: 'test', id: 'test-abc', w: 1000,
      front: { h: PAGE_H, strokes: [] },
      back: { h: PAGE_H, strokes: [{ pen: 'fueller', size: 7, color: '#000000', points: [[1, 2, 0, 0.5]] }] },
    } as unknown as Letter;
    const l = normalizeLetter(old);
    expect(l.back.items[0]).toMatchObject({ kind: 'stroke', pen: 'fountain', points: [[1, 2, 0, 0.5]] });
    expect(formatOf(l)).toBe('portrait');
  });
  it('have the same card width as before on every screen', () => {
    for (const w of [320, 375, 820, 1280]) expect(cardWidth('portrait', w, 700, 16, 520, 760)).toBe(Math.min(w - 32, 520));
  });
  it('unknown formats fall back to portrait', () => expect(formatOf({ format: 'round' })).toBe('portrait'));
});

describe('changing the format', () => {
  it('never moves the back, and makes it long enough', () => {
    const items = [stroke([[100, 100], [500, 1300]])];
    const l = convertSurface(surface(PAGE_H, items), 'back', 'landscape', boxOf);
    expect(l.items).toEqual(items);
    expect(l.h).toBe(PAGE_H);
    expect(convertSurface(surface(PAGE_H, []), 'back', 'landscape', boxOf).h).toBe(PAGE_H / 2);
    expect(convertSurface(l, 'back', 'portrait', boxOf)).toEqual(surface(PAGE_H, items));
  });
  it('moves a name on the front without resizing it', () => {
    const l = convertSurface(surface(PAGE_H, [stroke([[300, 650], [700, 750]])]), 'front', 'landscape', boxOf);
    const s = l.items[0] as StrokeItem;
    expect(l.h).toBe(pageH('landscape'));
    expect(s.size).toBe(8);
    expect(s.points[1][0] - s.points[0][0]).toBe(400);
    expect(s.points[1][1] - s.points[0][1]).toBeCloseTo(100);
    expect((s.points[0][1] + s.points[1][1]) / 2 / l.h).toBeCloseTo(700 / PAGE_H);
  });
  it('shrinks a tall front evenly, inside the card, keeping times and pressure', () => {
    const l = convertSurface(surface(PAGE_H, [stroke([[200, 50], [800, 1350]]), image(400, 300, 200, 100)]), 'front', 'landscape', boxOf);
    const s = l.items[0] as StrokeItem;
    const im = l.items[1] as ImageItem;
    const k = s.size / 8;
    expect(k).toBeLessThan(1);
    expect((s.points[1][0] - s.points[0][0]) / 600).toBeCloseTo(k, 3);
    expect((s.points[1][1] - s.points[0][1]) / 1300).toBeCloseTo(k, 3);
    expect(im.w / im.h).toBeCloseTo(2);
    expect(s.points[0][1]).toBeGreaterThanOrEqual(39.9);
    expect(s.points[1][1]).toBeLessThanOrEqual(l.h - 39.9);
    expect(s.points.map((p) => [p[2], p[3]])).toEqual([[0, 0.4], [10, 0.4]]);
  });
  it('asks only when the front has something on it', () => {
    expect(formatMovesFront(surface(PAGE_H, []), 'landscape')).toBe(false);
    expect(formatMovesFront(surface(PAGE_H, [image(0, 0, 10, 10)]), 'landscape')).toBe(true);
    expect(formatMovesFront(surface(PAGE_H, [image(0, 0, 10, 10)]), 'portrait')).toBe(false);
  });
  it('survives sealing and opening', async () => {
    const l = { v: 2, id: 'a-b', name: 'A', slug: 'a', w: 1000, format: 'landscape', front: surface(707, []), back: surface(707, []), photo: null, createdAt: '', updatedAt: '' } as Letter;
    expect(formatOf(normalizeLetter(await unseal<Letter>(await seal(l, l.id), l.id)))).toBe('landscape');
  });
});
