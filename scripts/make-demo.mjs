// Generates examples/demo.json, the example letter shown on the demo site (code: "demo").
import { writeFile } from 'node:fs/promises';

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
  'this letter writes itself the way it was written, in the same order and rhythm.\n\n' +
  'With an iPad and a pencil it replays real handwriting, stroke by stroke. You can also type, add photos, and pick a card for the front.\n\n' +
  'Write your own, and send everyone their own private link.';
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
await writeFile(new URL('../examples/demo.json', import.meta.url), JSON.stringify(letter, null, 1));
console.log('wrote examples/demo.json');
