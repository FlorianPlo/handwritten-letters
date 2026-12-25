/** Saves a letter as one HTML file: the letter, its pictures and the program that shows it. Nothing is uploaded, and the file works offline. */
import { artKey, artUrl } from '../cards';
import { CANVAS_W, PAPER } from '../config';
import { cleanPassword, slugify } from '../codes';
import { seal } from '../crypto';
import { formatOf } from '../format';
import { presetMarkup } from '../presets';
import { drawItem, preloadImages } from '../render';
import { S } from '../strings';
import type { Letter, Surface } from '../types';
import { esc } from './dom';

/** Inside <script type="application/json"> nothing may look like the end of it. */
const inScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

async function dataUrl(src: string): Promise<string> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`${res.status} ${src}`);
  const blob = await res.blob();
  return new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}

/** The card picture the letter uses, if it's one of ours. Drawn designs are part of the program. */
async function art(l: Letter): Promise<Record<string, string>> {
  const id = l.front.preset;
  if (l.front.background || !id) return {};
  const format = formatOf(l);
  const other = format === 'portrait' ? 'landscape' : 'portrait';
  for (const f of [format, other] as const) {
    const url = artUrl(id, f);
    if (url) return { [artKey(id, f)]: await dataUrl(url) };
  }
  return {};
}

async function picture(src: string): Promise<HTMLImageElement> {
  const im = new Image();
  im.src = src;
  await im.decode();
  return im;
}

/** One finished side of the card as a picture. */
async function side(s: Surface, l: Letter, own: Record<string, string>): Promise<string> {
  const c = document.createElement('canvas');
  c.width = CANVAS_W;
  c.height = Math.round(s.h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, c.width, c.height);
  let behind = s.background ?? Object.values(own)[0];
  if (!behind && s.preset) {
    // A size, because Firefox doesn't draw pictures without one.
    const svg = presetMarkup(s.preset, false, formatOf(l)).replace('<svg ', `<svg width="${c.width}" height="${c.height}" `);
    if (svg) behind = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  if (behind) {
    const im = await picture(behind);
    const k = Math.max(c.width / im.naturalWidth, c.height / im.naturalHeight);
    const [w, h] = [im.naturalWidth * k, im.naturalHeight * k];
    ctx.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h);
  }
  await preloadImages(s.items);
  for (const it of s.items) drawItem(ctx, it);
  return c.toDataURL('image/jpeg', 0.85);
}

/**
 * Some previews (Files and Mail on iPhones above all) show HTML files without running them.
 * There the finished letter appears as pictures instead of an empty page. (Not in a <noscript>: Apple's
 * previews ignore that. The first script on the page hides it before it can be seen.)
 */
async function withoutScript(l: Letter, own: Record<string, string>): Promise<string> {
  const sides = [await side(l.front, l, own), await side(l.back, l, {}), ...(l.photo ? [l.photo] : [])];
  return `<main class="still"><p>${S.letterFile.stillHint}</p>${sides.map((src) => `<img alt="" src="${esc(src)}" />`).join('')}</main>`;
}

export const letterHtmlName = (l: Pick<Letter, 'name'>) => `letter-for-${slugify(l.name)}.html`;

/** With a password the letter is encrypted, and only the password opens it. */
export async function letterHtml(letter: Letter, password?: string): Promise<File> {
  const { js, css } = await import('virtual:letter-file');
  // The id is the key to the online copy, if there is one. It has no business in here.
  const l: Letter = { ...letter, id: 'file' };
  const own = await art(l);
  const data = password ? await seal(l, cleanPassword(password)) : l;
  const still = password ? `<main class="still"><p>${S.letterFile.stillLocked}</p></main>` : await withoutScript(l, own);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex, nofollow" />
<meta name="theme-color" content="#efe9dd" />
<title>${S.letterFile.title}</title>
<script>document.documentElement.className = 'js'</script>
<style>${css.replace(/<\/style/gi, '<\\/style')}
.still { display: grid; gap: 20px; justify-items: center; padding: 20px 16px; text-align: center; }
.js .still { display: none; }
.still img { display: block; width: 100%; max-width: 620px; border-radius: 4px; }</style>
</head>
<body>
<div id="app">${still}</div>
<script type="application/json" id="art">${inScript(own)}</script>
<script type="application/json" id="letter">${inScript(data)}</script>
<script>${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>
</body>
</html>
`;
  return new File([html], letterHtmlName(l), { type: 'text/html' });
}
