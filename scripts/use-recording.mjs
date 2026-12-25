/**
 * Turns ONE letter you wrote yourself into the example letter (examples/demo.json, code "demo").
 *
 *   node scripts/use-recording.mjs <file> [--letter <name>] [--name <name>] [--allow-photos] [--dry-run]
 *   node scripts/use-recording.mjs --status
 *
 * <file> is a draft (letters/drafts/<name>.json), a saved letter (letters/<name>-….json)
 * or a backup from the write page ("Download backup"). How to record one: docs/record-example.md.
 *
 * The example is public. So this only ever takes the one letter you name, copies the fields it knows
 * instead of removing the ones it doesn't want, and never prints anything about other letters.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { BACK_REPLAY, PAGE_H } from '../src/config.ts';
import { buildTimeline } from '../src/timeline.ts';

const target = new URL('../examples/demo.json', import.meta.url);

function stop(...lines) {
  console.error(lines.join('\n'));
  process.exit(1);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      letter: { type: 'string' },
      name: { type: 'string', default: 'friend' },
      'allow-photos': { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      status: { type: 'boolean', default: false },
    },
  });
} catch (e) {
  stop(e.message);
}
const { values: opt, positionals } = args;

if (opt.status) {
  // Exit code 0 = recorded, 1 = still the placeholder, so a checklist can use it.
  const now = await readFile(target, 'utf8').then(JSON.parse, () => null);
  if (!now) stop('examples/demo.json is missing or broken. "npm run demo" makes the placeholder.');
  if (now.example?.placeholder !== false) stop('PLACEHOLDER: the example letter is still the typed one. See docs/record-example.md.');
  console.log('RECORDED: the example letter is a real recording.');
  process.exit(0);
}

if (positionals.length !== 1) stop('Which file? node scripts/use-recording.mjs <file>', 'How to record one: docs/record-example.md');

let data;
try {
  data = JSON.parse(await readFile(positionals[0], 'utf8'));
} catch (e) {
  // JSON errors quote the file, so only the kind of problem is shown.
  stop(e.code === 'ENOENT' ? `There is no file ${positionals[0]}` : `Could not read ${positionals[0]} as JSON.`);
}

// ---------------------------------------------------------------- find the one letter

const fold = (s) => String(s ?? '').normalize('NFC').trim().toLowerCase();
const isLetter = (l) => !!l && typeof l === 'object' && Array.isArray(l.back?.items) && Array.isArray(l.front?.items);
const matches = (l) => fold(l.name) === fold(opt.letter) || fold(l.slug) === fold(opt.letter);

let picked;
let source;
if (isLetter(data)) {
  picked = data;
  source = 'the letter in this file';
  if (opt.letter && !matches(picked)) stop('The letter in this file has another name. Nothing was changed.');
} else if (Array.isArray(data?.drafts) || Array.isArray(data?.letters)) {
  // A saved letter also has a draft. The draft is what was on the screen last.
  const drafts = (data.drafts ?? []).filter(isLetter);
  const known = new Set(drafts.map((d) => d.savedId).filter(Boolean));
  const all = [...drafts, ...(data.letters ?? []).filter((l) => isLetter(l) && !known.has(l.id))];
  if (!all.length) stop('This backup has no letters in it.');
  if (!opt.letter && all.length > 1) {
    stop(`This is a backup with ${all.length} letters. Only one may become public, so say which:`, '  --letter "the name you gave it on the write page"');
  }
  const found = opt.letter ? all.filter(matches) : all;
  if (!found.length) stop('No letter with exactly that name in this backup. Nothing was changed.');
  if (found.length > 1) stop(`${found.length} letters have that name. Rename the right one on the write page and download the backup again.`);
  picked = found[0];
  source = opt.letter ? 'the letter you named; others in this backup were not used' : 'the only letter in this backup';
} else {
  stop('This is neither a letter nor a backup from the write page.', 'An encrypted "Letter file" can’t be used; take the draft or the backup.');
}

// ---------------------------------------------------------------- copy what a letter needs, nothing else

const r1 = (n) => Math.round(n * 10) / 10;
const num = (n) => (Number.isFinite(n) ? n : 0);

/** Same writing with the clock starting at 0. Only differences matter for the replay. */
function cleanItems(items) {
  const t0 = Math.min(...items.map((it) => (it.kind === 'stroke' ? it.points?.[0]?.[2] : it.kind === 'text' ? it.times?.[0] : it.t)).filter(Number.isFinite));
  const t = (v) => Math.max(0, Math.round(num(v) - (Number.isFinite(t0) ? t0 : 0)));
  return items.flatMap((it) => {
    if (it.kind === 'stroke')
      return it.points?.length
        ? [{ kind: 'stroke', pen: it.pen, size: it.size, color: it.color, points: it.points.map(([x, y, pt, p]) => [r1(x), r1(y), t(pt), Math.round(num(p) * 1000) / 1000]) }]
        : [];
    if (it.kind === 'text')
      return it.text?.trim() ? [{ kind: 'text', x: r1(it.x), y: r1(it.y), w: it.w, font: it.font, size: it.size, color: it.color, text: it.text, times: it.times.map(t) }] : [];
    if (it.kind === 'image') return [{ kind: 'image', x: r1(it.x), y: r1(it.y), w: r1(it.w), h: r1(it.h), src: it.src, t: t(it.t) }];
    return [];
  });
}

function cleanSurface(s, fallbackH) {
  const out = { h: s.h ?? fallbackH, items: cleanItems(s.items) };
  if (s.preset) out.preset = s.preset;
  if (s.background) out.background = s.background;
  if (s.layers?.length) out.layers = s.layers.map(({ src, x, y, w, h, motion }) => ({ src, x, y, w, h, motion }));
  if (s.flair) out.flair = s.flair;
  return out;
}

const format = picked.format === 'landscape' ? 'landscape' : 'portrait';
const pageH = format === 'landscape' ? PAGE_H / 2 : PAGE_H;
const front = cleanSurface(picked.front, pageH);
const back = cleanSurface(picked.back, pageH);
const name = opt.name.trim() || 'friend';
/** The format needs the date fields; the real ones are nobody's business. */
const noDate = '2000-01-01T00:00:00.000Z';
const letter = {
  example: { placeholder: false, format, backH: back.h },
  v: 2,
  id: 'demo',
  name,
  slug: 'demo',
  w: 1000,
  ...(format === 'landscape' ? { format } : {}),
  front,
  back,
  photo: picked.photo ?? null,
  createdAt: noDate,
  updatedAt: noDate,
};

// ---------------------------------------------------------------- checks

const count = (s, kind) => s.items.filter((i) => i.kind === kind).length;
const strokes = count(back, 'stroke');
const photos = count(front, 'image') + count(back, 'image') + (front.background ? 1 : 0) + (front.layers?.length ?? 0) + (letter.photo ? 1 : 0);
const typed = [...back.items, ...front.items].filter((i) => i.kind === 'text');
const time = buildTimeline(back.items, BACK_REPLAY);
const json = JSON.stringify(letter);
const kb = (n) => `${Math.round(n / 1024)} KB`;
const secs = (ms) => `${Math.round(ms / 1000)} s`;

if (!strokes) stop('There is no handwriting on the back of this letter, so there is nothing to show. Nothing was changed.');
if (photos && !opt['allow-photos']) {
  stop(
    `This letter has ${photos} ${photos === 1 ? 'photo' : 'photos'} in it (front, back or end photo), and the example is public. Nothing was changed.`,
    'Remove them on the write page, or if everyone may see them, run this again with --allow-photos.',
  );
}

const warnings = [];
if (count(back, 'text')) warnings.push('There is typed text on the back. The example should be handwriting only.');
if (photos) warnings.push(`${photos} photo(s) will be public.`);
if (strokes < 40) warnings.push(`Only ${strokes} strokes on the back. 40 to 70 words are usually well over 100.`);
if (time.duration < BACK_REPLAY.minMs) warnings.push(`The replay takes only ${secs(time.duration)}. A bit more text makes it 20 to 30 seconds.`);
if (back.h > pageH) warnings.push(`The back is ${(back.h / pageH).toFixed(1)} pages long. One page fits the start page best.`);
if (!front.preset && !front.background && !front.items.length) warnings.push('The front is empty. Pick a card design for it.');
const gz = gzipSync(json).length;
if (gz > 600 * 1024) warnings.push(`The file is ${kb(gz)} to download. The start page loads it straight away, so below 600 KB is better.`);

const before = await readFile(target, 'utf8').then(JSON.parse, () => null);
if (!opt['dry-run']) await writeFile(target, json);

console.log(`Took: ${source}`);
console.log(`Back: ${strokes} strokes, ${format}, replay ${secs(time.duration)}, written in ${secs(time.original)}`);
console.log(`Size: ${kb(json.length)}, ${kb(gz)} to download`);
console.log(`Greeting: “Something landed for you, ${name}.” (change it with --name)`);
console.log('Left out: its real code and link, the name you gave it, dates, and everything else not needed to show it');
for (const t of typed) console.log(`Typed text that will be public: ${JSON.stringify(t.text)}`);
for (const w of warnings) console.log(`Careful: ${w}`);
if (opt['dry-run']) console.log('\nOnly a check. Nothing was written.');
else {
  console.log(`\nexamples/demo.json is now this recording${before?.example?.placeholder === false ? ' (it replaced an earlier one; git still has that if it was committed)' : ' (the typed placeholder is gone)'}.`);
  console.log('Read it once more at http://localhost:5173/letter/#demo before you commit it: from then on it is public.');
}
