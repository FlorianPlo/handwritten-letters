// Generates examples/demo.json, the typed placeholder for the example letter (code: "demo").
// A real, handwritten one is put in its place by scripts/use-recording.mjs (see docs/record-example.md).
import { readFile, writeFile } from 'node:fs/promises';

const target = new URL('../examples/demo.json', import.meta.url);

// Handwriting can't be generated again, so only the placeholder is replaced without asking.
const old = await readFile(target, 'utf8').then((s) => JSON.parse(s), (e) => (e.code === 'ENOENT' ? null : { broken: true }));
if (old && old.example?.placeholder !== true && !process.argv.includes('--force')) {
  console.error('examples/demo.json is a recorded letter, not the placeholder. Nothing was changed.');
  console.error('To go back to the typed placeholder anyway: npm run demo -- --force');
  process.exit(1);
}

let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

function typed(text, start) {
  const times = [];
  let t = start;
  for (const ch of text) {
    t += 60 + rnd() * 90;
    if (ch === '\n') t += 450;
    if (ch === '.' || ch === '!') t += 300;
    if (ch === ',') t += 140;
    times.push(Math.round(t));
  }
  return times;
}

const body =
  'Dear friend,\n\n' +
  'this letter is only typed, but it takes its time: one character after the other, as if someone was writing it right now.\n\n' +
  'Written with an Apple Pencil on an iPad, it would be real handwriting, stroke by stroke. You can also add photos and pick a card for the front.\n\n' +
  'Who would you write to?';
const bodyTimes = typed(body, 500);

// A hand-drawn-looking heart after the text.
const heart = [];
let t = bodyTimes.at(-1) + 700;
for (let i = 0; i <= 90; i++) {
  const a = (i / 90) * Math.PI * 2;
  const x = 16 * Math.sin(a) ** 3;
  const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
  t += 9 + rnd() * 6;
  heart.push([+(780 + x * 4.2 + rnd()).toFixed(1), +(1230 - y * 4.2 + rnd()).toFixed(1), Math.round(t), +(0.3 + 0.25 * Math.sin(i / 9) ** 2).toFixed(2)]);
}

const front = {
  h: 1414,
  preset: 'night',
  items: [
    { kind: 'text', x: 130, y: 520, w: 740, font: 'hand', size: 120, color: '#fdf6e3', text: 'For you', times: typed('For you', 0) },
  ],
};
const back = {
  h: 1414,
  items: [
    { kind: 'text', x: 90, y: 120, w: 820, font: 'hand', size: 50, color: '#1b2a4a', text: body, times: bodyTimes },
    { kind: 'stroke', pen: 'fountain', size: 9, color: '#a3312b', points: heart },
  ],
};

const letter = {
  /** About this file: `placeholder` says whether the real recording is still missing; the start page reserves the space for the sheet with the rest. */
  example: { placeholder: true, format: 'portrait', backH: back.h },
  v: 2,
  id: 'demo',
  name: 'friend',
  slug: 'demo',
  w: 1000,
  front,
  back,
  photo: null,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};
await writeFile(target, JSON.stringify(letter, null, 1));
console.log('wrote examples/demo.json (typed placeholder)');
