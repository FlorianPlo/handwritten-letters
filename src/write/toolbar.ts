import { ERASER_SIZES, FONTS, INKS, TEXT_SIZES } from '../config';
import { PENS, SIZES } from '../pens';
import { drawStroke } from '../render';
import { linksOn } from '../share';
import { S } from '../strings';
import type { FontId, PenId, StrokeItem } from '../types';
import { esc } from './dom';
import { ICONS } from './icons';

const E = S.editor;
const PEN_IDS = Object.keys(PENS) as PenId[];
const FONT_IDS = Object.keys(FONTS) as FontId[];
const TOOLS = ['pen', 'text', 'erase', 'move'] as const;

// ---- samples: what a choice looks like on the card, about half its real size
const strokes = new Map<string, string>();
/** Drawn with the real pen, so the sample is honest. */
export function penSample(pen: PenId, mul = 1): string {
  const key = `${pen}-${mul}`;
  let src = strokes.get(key);
  if (!src) {
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 56;
    const points: StrokeItem['points'] = Array.from({ length: 31 }, (_, i) => {
      const u = i / 30;
      return [18 + 84 * u, 28 - 9 * Math.sin(u * Math.PI * 2), i * 12, 0.3 + 0.45 * Math.sin(u * Math.PI)];
    });
    drawStroke(c.getContext('2d')!, { kind: 'stroke', pen, size: PENS[pen].size * mul, color: INKS[0].color, points });
    strokes.set(key, (src = c.toDataURL()));
  }
  return `<img class="sample" src="${src}" width="60" height="28" alt="" draggable="false" />`;
}
export const fontSample = (font: FontId, size = 60) =>
  `<span class="sample aa" style="font-family:${esc(FONTS[font].css)};font-size:${Math.round(size * 0.3)}px" aria-hidden="true">Aa</span>`;
const eraserSample = (r: number) => `<span class="sample dot" aria-hidden="true"><i style="width:${Math.round(r * 0.56)}px"></i></span>`;

const radio = (data: string, sample: string, label: string) =>
  `<button role="menuitemradio" ${data}>${sample}<span>${label}</span>${ICONS.check}</button>`;
const lbl = (s: string) => `<span class="lbl">${s}</span>`;
const act = (id: string, label: string, attrs = '') => `<button role="menuitem" data-act="${id}" ${attrs}>${label}</button>`;

export function saveLabel(): string {
  return linksOn() ? E.send : E.save;
}

export function toolbarHtml(): string {
  return `
    <header class="bar">
      <div class="row top">
        <button class="ghost icon-btn" data-act="back" aria-label="${S.list.title}">${ICONS.back}${lbl(S.list.title)}</button>
        <div class="seg sides" role="group" aria-label="${E.sideLabel}">
          <button data-side="front">${E.front}</button>
          <button data-side="back">${E.backSide}</button>
        </div>
        <span class="spacer"></span>
        <div class="pair">
          <button class="ghost icon-btn" data-act="undo" title="${E.undo} (⌘Z)" aria-label="${E.undo}">${ICONS.undo}</button>
          <button class="ghost icon-btn" data-act="redo" title="${E.redo} (⇧⌘Z)" aria-label="${E.redo}">${ICONS.redo}</button>
        </div>
        <button class="icon-btn preview" data-act="preview" aria-label="${E.preview}">${ICONS.preview}${lbl(E.preview)}</button>
        <button class="primary save" data-act="save">${saveLabel()}</button>
      </div>
      <div class="row tools">
        <div class="menu tool-menu">
          <button class="pick" data-menu="tool" aria-haspopup="dialog" aria-expanded="false"><span class="now"></span>${ICONS.caret}</button>
          <div class="panel" data-panel="tool" role="group" aria-label="${E.toolLabel}">
            <div class="seg">
              ${TOOLS.map((t) => `<button data-tool="${t}" title="${E.tools[t]}" aria-label="${E.tools[t]}">${ICONS[t]}${lbl(E.tools[t])}</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="menu" data-for="pen text erase">
          <button class="pick" data-menu="type" aria-haspopup="menu" aria-expanded="false"><span class="now"></span>${ICONS.caret}</button>
          <div class="panel" data-panel="type" role="menu">
            <div class="options" data-for="pen">${PEN_IDS.map((id) => radio(`data-pen="${id}"`, penSample(id), S.pens[id])).join('')}</div>
            <div class="options" data-for="text">${FONT_IDS.map((f) => radio(`data-font="${f}"`, fontSample(f), S.fonts[f])).join('')}</div>
            <div class="options" data-for="erase">${(['detail', 'object'] as const).map((m) => radio(`data-emode="${m}"`, `<span class="sample">${ICONS[m]}</span>`, E.eraseModes[m])).join('')}</div>
          </div>
        </div>
        <div class="menu" data-for="pen text erase">
          <button class="pick" data-menu="size" aria-haspopup="menu" aria-expanded="false"><span class="now"></span>${ICONS.caret}</button>
          <div class="panel" data-panel="size" role="menu" aria-label="${E.sizeLabel}">
            <div class="options" data-for="pen">${SIZES.map((s) => radio(`data-size="${s.mul}"`, '<span class="sample pen"></span>', s.label)).join('')}</div>
            <div class="options" data-for="text">${TEXT_SIZES.map((s) => radio(`data-tsize="${s.size}"`, fontSample('sans', s.size), s.label)).join('')}</div>
            <div class="options" data-for="erase">${ERASER_SIZES.map((s) => radio(`data-esize="${s.r}"`, eraserSample(s.r), s.label)).join('')}</div>
          </div>
        </div>
        <div class="menu" data-for="pen text move">
          <button class="pick colour" data-menu="colour" aria-haspopup="dialog" aria-expanded="false"><span class="ink"></span></button>
          <div class="panel inks" data-panel="colour" role="group" aria-label="${E.colourLabel}">
            <div class="swatches">
              ${INKS.map((i) => `<button data-ink="${i.color}" title="${S.inks[i.id]}" aria-label="${S.inks[i.id]}" style="--c:${i.color}"></button>`).join('')}
            </div>
            <label class="custom"><i></i><span>${S.inks.custom}</span><input type="color" value="#1b2a4a" aria-label="${S.inks.custom}" /></label>
          </div>
        </div>
        <button class="primary icon-btn done" data-act="text-done" aria-label="${E.textDone}">${ICONS.check}${lbl(E.textDone)}</button>
        <span class="spacer"></span>
        <button class="lift" data-act="image">${E.image}</button>
        <button class="lift" data-menu="designs" data-only="front" aria-haspopup="dialog" aria-expanded="false">${E.design}</button>
        <button class="lift" data-act="extend" data-only="back">${E.extend}</button>
        <button class="lift lift-wide" data-act="shrink" data-only="back">${E.shrink}</button>
        <button class="lift lift-wide" data-act="photo" data-only="back">${E.endPhoto}</button>
        <div class="menu more-menu">
          <button class="icon-btn ghost" data-menu="more" aria-haspopup="menu" aria-expanded="false" aria-label="${E.more}" title="${E.more}">${ICONS.more}</button>
          <div class="panel" data-panel="more" role="menu" aria-label="${E.more}">
            <div class="options">
              ${act('preview', E.preview, 'class="in-more-small"')}
              ${act('image', E.image, 'class="in-more"')}
              <button role="menuitem" class="in-more" data-menu="designs" data-only="front" aria-haspopup="dialog" aria-expanded="false">${E.design} …</button>
              ${act('extend', E.extend, 'class="in-more" data-only="back"')}
              ${act('shrink', E.shrink, 'class="in-more wide-too" data-only="back"')}
              ${act('photo', E.endPhoto, 'class="in-more wide-too" data-only="back"')}
              <button role="menuitemcheckbox" data-act="finger" data-keep>${E.fingerDraws}${ICONS.check}</button>
              ${act('clear', E.clear)}
            </div>
          </div>
        </div>
        <div class="panel designs" data-panel="designs" role="group" aria-label="${E.design}" data-keep></div>
      </div>
    </header>`;
}
