import '../base.css';
import './write.css';
import { slugify, showPin } from '../codes';
import {
  BACK_REPLAY, CANVAS_W, DEFAULT_INK, ERASER_SIZES, EXTEND_H, FONTS, GUIDES, INKS, MAX_H, PAGE_GUTTER,
  SHEET_MAX_W, TEXT_LINE, TEXT_SIZES,
} from '../config';
import { cryptoAvailable } from '../crypto';
import { convertSurface, formatMovesFront, formatOf, FORMATS, pageH } from '../format';
import { PENS, SIZES } from '../pens';
import { isDarkBackground, mountBackground, presetById, presetMarkup, presetsFor } from '../presets';
import { imageFor, itemBox, preloadImages, setLiveImage, SurfaceCanvas, textBox } from '../render';
import { esc, h } from './dom';
import { imageCanvas, itemHit, rubImage, rubStroke, rubText } from './erase';
import { handleDeleteLink } from './delete-link';
import { fileChoice, setFileChoice } from './file-pane';
import { ICONS } from './icons';
import { setupMenus } from './menu';
import { showSaved } from './saved';
import { fontSample, penSample, saveLabel, toolbarHtml } from './toolbar';
import { allShares, importShares, isLive, LinkError, linksOn, shareFor, unpublish } from '../share';
import { SITE } from '../site.config';
import {
  copyText, download, drafts, isEmptyDraft, letterFile, letterStore, letterUrl, normalizeDraft, putLetter,
  type Draft, type LetterStore,
} from '../store';
import { fmtDuration, S } from '../strings';
import { buildTimeline } from '../timeline';
import type { CardFormat, FontId, ImageItem, Item, Letter, LetterMeta, PenId, StrokeItem, Surface, SurfaceKind, TextItem } from '../types';

const app = document.getElementById('app')!;
let store: LetterStore;

/** Too light to read on paper. */
function isLightInk(c: string): boolean {
  const n = parseInt(c.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 190;
}

const emptySurface = (format: CardFormat = 'portrait'): Surface => ({ h: pageH(format), items: [], preset: null, background: null });

let teardown: (() => void) | null = null;
function clearView(): void {
  teardown?.();
  teardown = null;
  app.innerHTML = '';
}

async function readImage(file: File, maxSide: number): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const scale = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * scale);
    c.height = Math.round(im.naturalHeight * scale);
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
    const keepAlpha = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/webp';
    return { src: c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.85), w: c.width, h: c.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------- list

interface Row {
  /** Key of the draft. */
  slug: string;
  /** Empty while the letter has no name yet. */
  name: string;
  draft?: Draft;
  saved?: LetterMeta;
}

/** The key letters without a name get: letter, letter-2, … */
const UNNAMED = 'letter';
const isUnnamedSlug = (slug: string) => /^letter(-\d+)?$/.test(slug);
function freeSlug(taken: { has(slug: string): boolean }, base = UNNAMED): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const slug = `${base.slice(0, 20).replace(/-+$/, '')}-${n}`;
    if (!taken.has(slug)) return slug;
  }
}

/** Every letter there is on this device (and on the computer, with the dev server). */
async function allRows(): Promise<Map<string, Row>> {
  const local = await drafts.all();
  const mirrored = await store.listDrafts().catch(() => [] as Draft[]);
  const saved = await store.list().catch(() => [] as LetterMeta[]);

  const rows = new Map<string, Row>();
  for (const name of SITE.recipients) rows.set(slugify(name), { slug: slugify(name), name });
  for (const d of [...mirrored, ...local]) {
    const prev = rows.get(d.slug);
    if (prev?.draft && (isEmptyDraft(d) || (!isEmptyDraft(prev.draft) && prev.draft.updatedAt > d.updatedAt))) continue;
    rows.set(d.slug, { ...prev, slug: d.slug, name: d.name || prev?.name || (isUnnamedSlug(d.slug) ? '' : d.slug), draft: d });
  }
  const loose: LetterMeta[] = [];
  for (const m of saved) {
    const r = [...rows.values()].find((x) => x.draft?.savedId === m.id) ?? rows.get(m.slug);
    if (r?.saved || (r?.draft?.savedId && r.draft.savedId !== m.id)) loose.push(m);
    else rows.set(r?.slug ?? m.slug, { ...r, slug: r?.slug ?? m.slug, name: r?.name || m.name, saved: m });
  }
  // Saved letters whose key now belongs to another letter get their own entry instead of vanishing.
  for (const m of loose) {
    const slug = freeSlug(rows, m.slug);
    rows.set(slug, { slug, name: m.name, saved: m });
  }
  return rows;
}

const showDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Saved letters from a backup, with their old codes. With the dev server they are files on the computer, so nothing to do. */
async function restoreLetters(list: unknown): Promise<number> {
  if (store.mode !== 'browser' || !Array.isArray(list)) return 0;
  let n = 0;
  for (const l of list as Letter[])
    if (typeof l?.id === 'string' && typeof l.slug === 'string' && typeof l.updatedAt === 'string' && l.front && l.back && (await putLetter(l))) n++;
  return n;
}

async function showList(): Promise<void> {
  clearView();
  const rows = await allRows();
  const links = linksOn();
  // Nothing here yet: one empty letter to start with.
  if (!rows.size) rows.set(UNNAMED, { slug: UNNAMED, name: '' });

  const el = h(`
    <div class="page list">
      <header>
        <h1>${S.list.title}</h1>
        <a class="muted" href="../">${S.home.title}</a>
      </header>
      <p class="muted mode">${store.mode === 'server' ? S.list.modeServer : links ? S.list.modeLinks : S.list.modeBrowser}</p>
      <ul></ul>
      <form class="add">
        <input type="text" placeholder="${S.list.namePlaceholder}" aria-label="${S.list.namePlaceholder}" autocomplete="off" />
        <button>${S.list.add}</button>
      </form>
      <footer>
        <button class="ghost" data-act="backup">${S.list.backup}</button>
        <label class="button ghost">${S.list.importBackup}<input type="file" accept="application/json" hidden /></label>
      </footer>
    </div>`);
  const ul = el.querySelector('ul')!;

  for (const r of rows.values()) {
    const n = r.draft ? r.draft.front.items.length + r.draft.back.items.length : 0;
    const started = !!r.draft && !isEmptyDraft(r.draft);
    const share = links && r.saved ? shareFor(r.saved.id) : null;
    const live = isLive(share);
    const fileOnly = !!r.saved && !live && (!links || !!fileChoice(r.saved.id).only);
    let status: string[] = [S.list.empty];
    if (r.saved && links) {
      const edited = !!r.draft?.dirty;
      status = live ? [S.list.linkUntil(showDate(share.expiresAt))] : [edited ? S.list.changed : S.list.saved];
      if (live && (edited || share.version !== r.saved.updatedAt)) status.push(S.list.changedSinceSent);
      if (live && share.pin) status.push(S.list.linkPin(showPin(share.pin)));
      if (share && !live) status.push(S.list.linkOver);
      if (links && fileOnly) status.push(S.list.fileOnly);
    } else if (r.saved) status = [r.draft?.dirty ? S.list.changed : S.list.saved];
    else if (started) status = [S.list.draft(n)];
    // Without a link service the plain link is all there is (the letter file goes online by hand).
    const canCopy = !!r.saved && (live || (!links && store.mode === 'server'));
    const canRemove = r.saved || started || (r.draft && !SITE.recipients.some((name) => slugify(name) === r.slug));
    const li = h(`
      <li class="${r.saved ? 'is-saved' : started ? 'is-draft' : ''}">
        <button class="name" data-act="open">${esc(r.name || S.list.unnamed)}</button>
        <span class="status">${status.map((t) => `<span>${t}</span>`).join(' ')}</span>
        <span class="actions${r.saved ? '' : ' solo'}">
          ${canCopy ? `<button data-act="copy">${S.list.copy}</button>` : ''}
          ${r.saved && !live ? `<button data-act="link">${fileOnly ? S.list.download : S.list.createLink}</button>` : ''}
          ${r.saved ? `<a class="button" href="${letterUrl(r.saved.id)}" target="_blank" rel="noopener">${S.list.open}</a>` : ''}
          ${canRemove ? `<button class="ghost" data-act="remove">${S.list.remove}</button>` : ''}
        </span>
      </li>`);
    li.addEventListener('click', async (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      const act = btn?.dataset.act;
      if (act === 'open') openEditor(r.slug, r.name, r.saved?.id);
      if (act === 'copy' && r.saved) {
        if (await copyText(letterUrl(r.saved.id))) btn!.textContent = S.list.copied;
        else prompt('Link', letterUrl(r.saved.id));
      }
      if (act === 'link' && r.saved) {
        showSaved(store, r.name, r.saved.id);
        // The dialog belongs to saved.ts; the list shows the new link once it's closed.
        document.querySelector('body > dialog.saved')?.addEventListener('close', () => el.isConnected && void showList());
      }
      if (act === 'remove') {
        const nothingInIt = !r.saved && !started;
        if (!nothingInIt && !confirm(S.list.confirmRemove(r.name, live ? 'copy' : r.saved && !links ? 'link' : null))) return;
        btn!.disabled = true;
        // The online copy goes first: once the letter is gone here, nobody could delete it any more.
        if (r.saved && share) {
          try {
            await unpublish(r.saved.id);
          } catch (err) {
            // Made in another browser: this one will never be allowed to, so don't keep the letter hostage.
            const never = err instanceof LinkError && err.kind === 'denied' && confirm(S.list.confirmRemoveHere);
            if (live && !never) {
              btn!.disabled = false;
              if (!(err instanceof LinkError && err.kind === 'denied')) alert(S.list.removeOnlineFailed);
              return;
            }
          }
        }
        if (r.saved) {
          await store.remove(r.saved.id);
          setFileChoice(r.saved.id, null);
        }
        await store.removeDraft(r.slug).catch(() => {});
        await drafts.remove(r.slug);
        showList();
      }
    });
    ul.append(li);
  }

  el.querySelector('form.add')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (el.querySelector('form.add input') as HTMLInputElement).value.trim();
    if (!name) {
      // An untouched letter without a name is as good as a new one.
      const blank = [...rows.values()].find((r) => !r.name && !r.saved && (!r.draft || (isEmptyDraft(r.draft) && !r.draft.savedId)));
      openEditor(blank?.slug ?? freeSlug(rows), '');
      return;
    }
    // A name that is already in the list opens that letter. Names without latin letters all share one key, so they have to match exactly.
    const slug = slugify(name);
    const same = [...rows.values()].find((r) => r.name === name) ?? (slug === UNNAMED ? undefined : rows.get(slug));
    if (same) openEditor(same.slug, same.name || name, same.saved?.id);
    else openEditor(freeSlug(rows, slug), name);
  });
  el.querySelector('[data-act="backup"]')!.addEventListener('click', async () => {
    const all = await drafts.all();
    const letters = await Promise.all((await store.list()).map((m) => store.get(m.id)));
    download(`letters-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ drafts: all, letters, shares: allShares() }));
  });
  el.querySelector('footer input[type="file"]')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { drafts?: Draft[]; letters?: unknown; shares?: unknown };
      if (!Array.isArray(data.drafts) && !Array.isArray(data.letters)) throw new Error('not a backup');
      const list = data.drafts ?? [];
      for (const d of list) {
        // Two letters can have the same key ("letter" on another device). The one that is here keeps it.
        const own = rows.get(d.slug);
        const other = own && (own.draft ? !isEmptyDraft(own.draft) : !!own.saved) && own.name !== d.name && (!d.savedId || (own.draft?.savedId ?? own.saved?.id) !== d.savedId);
        const slug = other ? freeSlug(rows, d.slug) : d.slug;
        const draft = normalizeDraft({ ...d, slug });
        rows.set(slug, { ...own, slug, name: d.name, draft });
        await drafts.put(draft);
      }
      const letters = await restoreLetters(data.letters);
      importShares(data.shares);
      alert(S.list.imported(list.length, letters));
    } catch {
      alert(S.list.importFailed);
    }
    showList();
  });
  app.append(el);
}

// ---------------------------------------------------------------- editor

async function openEditor(slug: string, name: string, savedId?: string): Promise<void> {
  let draft = await drafts.get(slug);
  const mirrored = (await store.listDrafts().catch(() => [] as Draft[])).find((d) => d.slug === slug);
  if (mirrored && (!draft || isEmptyDraft(draft) || mirrored.updatedAt > draft.updatedAt)) draft = mirrored;
  if (!draft && savedId) {
    try {
      const l = await store.get(savedId);
      draft = { slug, name: l.name, format: l.format, front: l.front, back: l.back, photo: l.photo, savedId: l.id, dirty: false, updatedAt: Date.now() };
    } catch {
      /* start empty */
    }
  }
  draft ??= { slug, name, front: emptySurface(), back: emptySurface(), photo: null, savedId: null, dirty: false, updatedAt: Date.now() };
  await preloadImages([...draft.front.items, ...draft.back.items]);
  showEditor(draft);
}

type Tool = 'pen' | 'text' | 'erase' | 'move';
type EraseMode = 'detail' | 'object';

/** A surface as it was at one moment, for undo. Items are copied one level deep; their arrays are never edited in place. */
interface Snapshot {
  items: Item[];
  h: number;
  preset: string | null;
  background: string | null;
  layers: Surface['layers'];
  flair: Surface['flair'];
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text'));

function showEditor(draft: Draft): void {
  clearView();
  let side: SurfaceKind = draft.back.items.length || draft.front.items.length ? 'back' : 'front';
  // Pen, size, colour etc. survive a reload (Safari reloads tabs now and then).
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem('hl-tools') ?? '{}') as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  const pick = <T,>(v: unknown, ok: (x: unknown) => boolean, fallback: T): T => (ok(v) ? (v as T) : fallback);
  let tool = pick<Tool>(saved.tool, (x) => ['pen', 'text', 'erase'].includes(x as string), 'pen');
  let pen = pick<PenId>(saved.pen, (x) => typeof x === 'string' && x in PENS, 'fountain');
  let sizeMul: number = pick(saved.sizeMul, (x) => SIZES.some((s) => s.mul === x), 1);
  let color: string = pick(saved.color, (x) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x), DEFAULT_INK);
  let font = pick<FontId>(saved.font, (x) => typeof x === 'string' && x in FONTS, 'hand');
  let textSize: number = pick(saved.textSize, (x) => typeof x === 'number' && x > 0, TEXT_SIZES[1].size);
  let eraseMode = pick<EraseMode>(saved.eraseMode, (x) => x === 'detail' || x === 'object', 'detail');
  let eraseR: number = pick(saved.eraseR, (x) => ERASER_SIZES.some((s) => s.r === x), ERASER_SIZES[1].r);
  // Phones have no pencil, so there the finger draws until someone turns it off.
  const onPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  let fingerDraws = (localStorage.getItem('hl-finger') ?? (onPhone ? '1' : '0')) === '1';
  let selected: number | null = null;

  const el = h(`
    <div class="editor">
      ${toolbarHtml()}
      <main class="scroller">
        <div class="about">
          <label class="for"><span>${S.editor.nameLabel}</span><input type="text" class="name" placeholder="${S.editor.namePlaceholder}" value="${esc(draft.name)}" autocomplete="off" /></label>
          <div class="seg formats" role="group" aria-label="${S.editor.formatLabel}">
            ${FORMATS.map((f) => `<button data-format="${f}" title="${S.editor.formats[f]}" aria-label="${S.editor.formats[f]}">${ICONS[f]}<span class="lbl">${S.editor.formats[f]}</span></button>`).join('')}
          </div>
        </div>
        <p class="hint" aria-live="polite"></p>
        <button class="choose-card in-more" data-act="choose-card" data-only="front">${S.editor.chooseCard}</button>
        <div class="sheet">
          <div class="preset-layer"></div>
          <div class="guides"></div>
          <canvas></canvas>
          <div class="snap-line" hidden></div>
          <div class="selection" hidden>
            <span class="handle" data-corner="nw"></span><span class="handle" data-corner="ne"></span>
            <span class="handle" data-corner="sw"></span><span class="handle" data-corner="se"></span>
            <span class="handle side" data-corner="e"></span>
          </div>
          <div class="selbar" hidden>
            <button data-act="edit-text">${S.editor.editText}</button>
            <button data-act="to-back">${S.editor.toBack}</button>
            <button data-act="as-background">${S.editor.asBackground}</button>
            <button data-act="delete-item">${S.editor.deleteItem}</button>
          </div>
          <div class="eraser-ring" hidden></div>
        </div>
        <p class="status muted"></p>
      </main>
      <input type="file" accept="image/*" class="pick-image" hidden />
      <input type="file" accept="image/*" class="pick-photo" hidden />
      <input type="file" accept="image/*" class="pick-bg" hidden />
    </div>`);
  app.append(el);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector(sel) as T;
  const scroller = $('.scroller');
  const sheet = $('.sheet');
  const presetLayer = $('.preset-layer');
  const canvas = $<HTMLCanvasElement>('canvas');
  const selectionEl = $('.selection');
  const selbar = $('.selbar');
  const snapLine = $('.snap-line');
  const ring = $('.eraser-ring');
  const statusEl = $('.status');
  const hintEl = $('.hint');
  const nameInput = $<HTMLInputElement>('input.name');
  const sc = new SurfaceCanvas(canvas);
  const surface = () => draft[side];
  const items = () => surface().items;
  const format = () => formatOf(draft);

  // ---- persistence
  let saveTimer = 0;
  let syncTimer = 0;
  let synced = store.mode === 'server';
  const syncToServer = async () => {
    clearTimeout(syncTimer);
    if (store.mode !== 'server') return;
    // Never overwrite the copy on the computer with an empty draft.
    if (isEmptyDraft(draft)) return;
    try {
      await store.putDraft(draft);
      synced = true;
    } catch {
      synced = false;
    }
    statusEl.textContent = statusText();
  };
  const persist = () => {
    clearTimeout(saveTimer);
    synced = false;
    saveTimer = window.setTimeout(async () => {
      draft.updatedAt = Date.now();
      await drafts.put(draft);
      statusEl.textContent = statusText();
    }, 400);
    clearTimeout(syncTimer);
    syncTimer = window.setTimeout(syncToServer, 2500);
  };
  const changed = () => {
    draft.dirty = true;
    persist();
  };
  const flush = async () => {
    clearTimeout(saveTimer);
    draft.updatedAt = Date.now();
    await drafts.put(draft);
    if (!synced) await syncToServer();
  };
  const statusText = () => {
    const parts = [synced ? S.editor.savedBoth : S.editor.savedLocal];
    const tl = buildTimeline(draft.back.items, BACK_REPLAY);
    if (draft.back.items.length) parts.push(S.editor.stats(fmtDuration(tl.duration), fmtDuration(tl.original)));
    return parts.join(' · ');
  };

  // ---- undo / redo, per side
  const hist: Record<SurfaceKind, { undo: Snapshot[]; redo: Snapshot[] }> = {
    front: { undo: [], redo: [] },
    back: { undo: [], redo: [] },
  };
  const snap = (): Snapshot => {
    const s = surface();
    return { items: s.items.map((i) => ({ ...i })), h: s.h, preset: s.preset ?? null, background: s.background ?? null, layers: s.layers ?? null, flair: s.flair ?? null };
  };
  let lastKey = '';
  let lastKeyAt = 0;
  /**
   * The whole card before a change of format, with its undo history. After the change both sides start a new
   * history, so an old step can never bring back a page of the wrong height. Undo goes back through the
   * change itself once nothing else is left to undo.
   */
  interface FormatStep {
    format: CardFormat;
    front: Surface;
    back: Surface;
    undo: Record<SurfaceKind, Snapshot[]>;
    before: FormatStep | null;
  }
  let formatUndo: FormatStep | null = null;
  let formatRedo: FormatStep | null = null;
  const canUndoFormat = () => !!formatUndo && !hist.front.undo.length && !hist.back.undo.length;
  const canRedoFormat = () => !!formatRedo && !hist.front.redo.length && !hist.back.redo.length;
  const formatStep = (): FormatStep => ({
    format: format(), front: draft.front, back: draft.back, undo: { front: hist.front.undo, back: hist.back.undo }, before: formatUndo,
  });
  const pushUndo = (s: Snapshot) => {
    formatRedo = null;
    const hh = hist[side];
    hh.undo.push(s);
    if (hh.undo.length > 100) hh.undo.shift();
    hh.redo = [];
    lastKey = '';
  };
  /** Remember the state before a change. Changes with the same key in quick succession (a colour drag) count as one. */
  const checkpoint = (key = '') => {
    const now = performance.now();
    if (key && key === lastKey && now - lastKeyAt < 1500) {
      lastKeyAt = now;
      return;
    }
    pushUndo(snap());
    lastKey = key;
    lastKeyAt = now;
  };
  const restore = (s: Snapshot) => {
    const surf = surface();
    surf.items = s.items.map((i) => ({ ...i }));
    surf.h = s.h;
    surf.preset = s.preset;
    surf.background = s.background;
    surf.layers = s.layers;
    surf.flair = s.flair;
    selected = null;
    mountBg();
    layout();
    changed();
  };
  const showFormat = () => {
    selected = null;
    lastKey = '';
    mountBg();
    resetClock();
    layout();
    changed();
  };
  const applyStep = (st: FormatStep) => {
    draft.format = st.format;
    draft.front = st.front;
    draft.back = st.back;
    hist.front = { undo: st.undo.front, redo: [] };
    hist.back = { undo: st.undo.back, redo: [] };
    formatUndo = st.before;
    showFormat();
  };
  const undoFormat = () => {
    const now = formatStep();
    applyStep(formatUndo!);
    formatRedo = now;
  };
  const redoFormat = () => {
    const next = formatRedo!;
    formatRedo = null;
    applyStep(next);
  };
  const setFormat = (to: CardFormat) => {
    commitText();
    if (gesture || to === format()) return;
    // Straight back to where we came from: exactly as it was.
    if (canUndoFormat() && formatUndo!.format === to) return undoFormat();
    if (canRedoFormat() && formatRedo!.format === to) return redoFormat();
    if (formatMovesFront(draft.front, to) && !confirm(S.editor.confirmFormat[to])) return;
    const before = formatStep();
    // Copies, because items are moved and resized in place and the old card has to stay untouched.
    const convert = (kind: SurfaceKind): Surface => {
      const s = convertSurface(draft[kind], kind, to, itemBox);
      return { ...s, items: s.items.map((i) => ({ ...i })) };
    };
    const front = convert('front');
    const back = convert('back');
    applyStep({ format: to, front, back, undo: { front: [], back: [] }, before });
    formatRedo = null;
  };
  const undo = () => {
    commitText();
    if (gesture) return;
    const hh = hist[side];
    const s = hh.undo.pop();
    if (!s) {
      if (canUndoFormat()) undoFormat();
      return;
    }
    hh.redo.push(snap());
    restore(s);
    lastKey = '';
  };
  const redo = () => {
    commitText();
    if (gesture) return;
    const hh = hist[side];
    const s = hh.redo.pop();
    if (!s) {
      if (canRedoFormat()) redoFormat();
      return;
    }
    hh.undo.push(snap());
    restore(s);
    lastKey = '';
  };

  // ---- surface clock: each surface has its own continuous timeline
  let clockOffset = 0;
  const lastTime = (s: Surface) => {
    let t = 0;
    for (const it of s.items) {
      if (it.kind === 'stroke') t = Math.max(t, it.points.at(-1)?.[2] ?? 0);
      else if (it.kind === 'text') t = Math.max(t, it.times.at(-1) ?? 0);
      else t = Math.max(t, it.t);
    }
    return t;
  };
  const resetClock = () => {
    clockOffset = lastTime(surface()) + 800 - performance.now();
  };
  const clock = (ts = performance.now()) => Math.round((ts > 1e11 || ts <= 0 ? performance.now() : ts) + clockOffset);

  // ---- layout
  let k = 1; // css px per logical unit
  const layout = () => {
    const cssW = Math.min(scroller.clientWidth - 2 * PAGE_GUTTER, SHEET_MAX_W);
    k = cssW / CANVAS_W;
    const s = surface();
    sc.resize(cssW, s.h);
    redraw();
    sheet.style.width = `${cssW}px`;
    sheet.style.setProperty('--line', `${GUIDES.line * k}px`);
    sheet.style.setProperty('--mx', `${GUIDES.marginX * k}px`);
    sheet.style.setProperty('--top', `${(GUIDES.top - GUIDES.line) * k}px`);
    sheet.style.setProperty('--page', `${pageH(format()) * k}px`);
    if (editing) placeTextarea();
    updateSelection();
  };
  const redraw = () => {
    sc.bakeAll(items());
    sc.frame();
  };
  const mountBg = () => mountBackground(presetLayer, side === 'front' ? draft.front : { preset: null, background: null }, true, format());

  /** The menu buttons show what is chosen, as a small sample and (where there's room) in words. */
  const syncOpeners = () => {
    const opener = (id: string, html: string, label: string) => {
      const b = $(`.pick[data-menu="${id}"]`);
      b.setAttribute('aria-label', label);
      b.title = label;
      const now = b.querySelector('.now')!;
      if (now.innerHTML !== html) now.innerHTML = html;
    };
    const word = (s: string) => `<span class="lbl">${s}</span>`;
    opener('tool', ICONS[tool], `${S.editor.toolLabel}: ${S.editor.tools[tool]}`);
    if (tool !== 'move') {
      const type = tool === 'pen' ? S.pens[pen] : tool === 'text' ? S.fonts[font] : S.editor.eraseModes[eraseMode];
      const sample = tool === 'pen' ? penSample(pen) : tool === 'text' ? fontSample(font) : ICONS[eraseMode];
      opener('type', `${sample}${word(type)}`, `${S.editor.typeLabels[tool]}: ${type}`);
      $('[data-panel="type"]').setAttribute('aria-label', S.editor.typeLabels[tool]);
      const size =
        tool === 'pen' ? SIZES.find((x) => x.mul === sizeMul)
          : tool === 'text' ? TEXT_SIZES.find((x) => x.size === textSize)
            : ERASER_SIZES.find((x) => x.r === eraseR);
      // A text that was pinched to its own size matches none of the four.
      const label = size?.label ?? String(textSize);
      opener('size', `<span>${label}</span>`, `${S.editor.sizeLabel}: ${label}`);
    }
    const colour = $('.pick.colour');
    colour.style.setProperty('--c', color);
    const name = S.inks[INKS.find((i) => i.color === color)?.id ?? 'custom'];
    colour.setAttribute('aria-label', `${S.editor.colourLabel}: ${name}`);
    colour.title = `${S.editor.colourLabel}: ${name}`;
  };

  // ---- card designs: built when first opened, because there are many and each one is a drawing
  const designs = $('.designs');
  let designsFor: CardFormat | null = null;
  let bgShown: string | null | undefined;
  const buildDesigns = () => {
    if (designsFor === format()) return;
    designsFor = format();
    bgShown = undefined;
    const groups = new Map<string, string[]>();
    for (const p of presetsFor(format())) groups.set(p.group, [...(groups.get(p.group) ?? []), p.id]);
    designs.dataset.format = format();
    designs.innerHTML = `
      <button data-act="bg-photo" class="thumb photo"><span></span>${S.editor.bgPhoto}</button>
      <button data-preset="" class="thumb plain"><span></span>${S.presets.plain}</button>
      ${[...groups]
        .map(
          ([g, ids]) =>
            `<p>${S.presetGroups[g] ?? g}</p>${ids.map((id) => `<button data-preset="${id}" class="thumb"><span>${presetMarkup(id, false, format())}</span>${S.presets[id] ?? id}</button>`).join('')}`,
        )
        .join('')}`;
  };
  const syncDesigns = () => {
    if (!designsFor) return;
    const front = draft.front;
    designs.querySelectorAll<HTMLElement>('.thumb').forEach((b) => {
      const is = b.dataset.act ? !!front.background : !front.background && (b.dataset.preset || null) === (front.preset ?? null);
      b.classList.toggle('on', is);
      b.setAttribute('aria-pressed', String(is));
    });
    if (bgShown !== front.background) {
      bgShown = front.background;
      designs.querySelector('.thumb.photo span')!.innerHTML = front.background ? `<img src="${front.background}" alt="" />` : '<i>+</i>';
    }
  };

  const syncUi = () => {
    localStorage.setItem('hl-tools', JSON.stringify({ tool, pen, sizeMul, color, font, textSize, eraseMode, eraseR }));
    const all = (sel: string, fn: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach(fn);
    const mark = (sel: string, on: (b: HTMLElement) => boolean) =>
      all(sel, (b) => {
        const is = on(b);
        b.classList.toggle('on', is);
        b.setAttribute(b.role?.startsWith('menuitem') ? 'aria-checked' : 'aria-pressed', String(is));
      });
    const disable = (act: string, off: boolean) => all(`[data-act="${act}"]`, (b) => ((b as HTMLButtonElement).disabled = off));
    const front = draft.front;
    mark('[data-side]', (b) => b.dataset.side === side);
    mark('[data-format]', (b) => b.dataset.format === format());
    mark('[data-tool]', (b) => b.dataset.tool === tool);
    mark('[data-pen]', (b) => b.dataset.pen === pen);
    mark('[data-font]', (b) => b.dataset.font === font);
    mark('[data-size]', (b) => Number(b.dataset.size) === sizeMul);
    mark('[data-tsize]', (b) => Number(b.dataset.tsize) === textSize);
    mark('[data-emode]', (b) => b.dataset.emode === eraseMode);
    mark('[data-esize]', (b) => Number(b.dataset.esize) === eraseR);
    mark('[data-ink]', (b) => b.dataset.ink === color);
    mark('[data-act="finger"]', () => fingerDraws);
    all('[data-for]', (g) => (g.hidden = !g.dataset.for!.split(' ').includes(tool)));
    all('[data-only]', (b) => (b.hidden = b.dataset.only !== side));
    syncOpeners();
    syncDesigns();
    const ownColour = !INKS.some((i) => i.color === color);
    $('.inks .custom').classList.toggle('on', ownColour);
    $('.inks .custom').style.setProperty('--c', ownColour ? color : '');
    const picker = $<HTMLInputElement>('.inks input[type="color"]');
    if (picker.value !== color) picker.value = color;
    el.classList.toggle('is-typing', !!editing);
    disable('extend', surface().h >= MAX_H);
    disable('shrink', !canShrink());
    disable('undo', !hist[side].undo.length && !editing && !canUndoFormat());
    disable('redo', !hist[side].redo.length && !canRedoFormat());
    disable('clear', !items().length);
    all('[data-act="photo"]', (b) => (b.textContent = draft.photo ? S.editor.endPhotoSet : S.editor.endPhoto));
    nameInput.removeAttribute('aria-invalid');
    sheet.dataset.side = side;
    sheet.dataset.tool = tool;
    sheet.dataset.dark = String(side === 'front' && (!!front.background || isDarkBackground(front)));
    hintEl.textContent =
      tool === 'text' ? S.editor.textHint : tool === 'erase' ? S.editor.eraseHint : tool === 'move' ? S.editor.moveHint
        : side === 'front' ? S.editor.frontHint : S.editor.backHint;
    statusEl.textContent = statusText();
    ring.style.width = ring.style.height = `${eraseR * 2 * k}px`;
    updateSelection();
  };

  const canShrink = () => {
    const s = surface();
    const newH = s.h - EXTEND_H;
    if (newH < pageH(format())) return false;
    return s.items.every((it) =>
      it.kind === 'stroke' ? it.points.every((p) => p[1] < newH) : it.kind === 'text' ? textBox(it).y < newH : it.y + it.h < newH,
    );
  };

  let frontInk: string | null = null;
  const setSide = (s: SurfaceKind) => {
    menus.close();
    commitText();
    selected = null;
    // Light ink is for dark fronts and can't be read on the paper of the back.
    if (s === 'back' && side === 'front' && isLightInk(color)) {
      frontInk = color;
      color = DEFAULT_INK;
    } else if (s === 'front' && side === 'back' && frontInk) {
      if (color === DEFAULT_INK) color = frontInk;
      frontInk = null;
    }
    side = s;
    mountBg();
    resetClock();
    layout();
    syncUi();
    scroller.scrollTop = 0;
  };

  const setTool = (t: Tool) => {
    commitText();
    tool = t;
    if (tool !== 'move') selected = null;
    ring.hidden = true;
  };

  // ---- coordinates
  let rect = canvas.getBoundingClientRect();
  const toLogical = (clientX: number, clientY: number) => ({
    x: ((clientX - rect.left) / rect.width) * CANVAS_W,
    y: ((clientY - rect.top) / rect.height) * surface().h,
  });

  // ---- strokes
  let current: StrokeItem | null = null;
  let drawId: number | null = null;
  let lastPenAt = 0;
  let rafPending = false;
  /** Draw the next frame with one item on top of the baked layer (the stroke being drawn, or the item being moved). */
  let liveItem: (() => Item | undefined) | null = null;
  const requestDraw = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      if (current) sc.frame(current, current.points.length);
      else sc.frame(liveItem?.());
      updateSelection();
    });
  };
  const addPoint = (ev: PointerEvent) => {
    if (!current) return;
    const { x, y } = toLogical(ev.clientX, ev.clientY);
    const p = ev.pointerType === 'pen' ? ev.pressure : 0.5;
    const pts = current.points;
    const prev = pts.at(-1);
    const t = Math.max(clock(ev.timeStamp), prev?.[2] ?? 0);
    if (prev && Math.hypot(prev[0] - x, prev[1] - y) < 0.4) return;
    pts.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, t, Math.round(p * 100) / 100]);
  };
  const capture = (target: Element, id: number) => {
    try {
      target.setPointerCapture(id);
    } catch {
      /* works without capture */
    }
  };
  const startStroke = (e: PointerEvent) => {
    capture(canvas, e.pointerId);
    drawId = e.pointerId;
    rect = canvas.getBoundingClientRect();
    current = { kind: 'stroke', pen, size: Math.round(PENS[pen].size * sizeMul * 10) / 10, color, points: [] };
    addPoint(e);
    requestDraw();
  };
  const finishStroke = (keep: boolean) => {
    if (current && keep && current.points.length) {
      checkpoint();
      items().push(current);
      sc.bake(current);
      changed();
    }
    current = null;
    drawId = null;
    sc.frame();
    syncUi();
  };

  // ---- eraser
  interface EraseRun {
    before: Snapshot;
    changed: boolean;
    lx: number;
    ly: number;
    images: Map<ImageItem, HTMLCanvasElement>;
  }
  const eraseAt = (run: EraseRun, x: number, y: number) => {
    const list = items();
    let touched = false;
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if (eraseMode === 'object') {
        if (itemHit(it, x, y, eraseR)) {
          list.splice(i, 1);
          touched = true;
        }
        continue;
      }
      if (it.kind === 'stroke') {
        const pieces = rubStroke(it, x, y, eraseR);
        if (pieces) {
          list.splice(i, 1, ...pieces);
          touched = true;
        }
      } else if (it.kind === 'text') {
        const r = rubText(it, x, y, eraseR);
        if (r === 'gone') list.splice(i, 1);
        else if (r) list[i] = r;
        touched ||= !!r;
      } else {
        let c = run.images.get(it);
        if (!c) {
          if (x < it.x - eraseR || x > it.x + it.w + eraseR || y < it.y - eraseR || y > it.y + it.h + eraseR) continue;
          c = imageCanvas(it, imageFor(it.src));
          run.images.set(it, c);
          setLiveImage(it, c);
        }
        touched = rubImage(it, c, x, y, eraseR) || touched;
      }
    }
    if (touched) {
      run.changed = true;
      selected = null;
    }
    return touched;
  };
  const eraseTo = (run: EraseRun, x: number, y: number) => {
    const d = Math.hypot(x - run.lx, y - run.ly);
    const n = Math.max(1, Math.ceil(d / (eraseR / 2)));
    let touched = false;
    for (let i = 1; i <= n; i++) touched = eraseAt(run, run.lx + ((x - run.lx) * i) / n, run.ly + ((y - run.ly) * i) / n) || touched;
    run.lx = x;
    run.ly = y;
    if (touched) {
      sc.bakeAll(items());
      requestDraw();
    }
  };
  const finishErase = async (run: EraseRun) => {
    if (!run.changed) return;
    pushUndo(run.before);
    // Images that were rubbed out become new transparent PNGs.
    for (const [it, c] of run.images) {
      const i = items().indexOf(it);
      setLiveImage(it, null);
      if (i < 0) continue;
      const next: ImageItem = { ...it, src: c.toDataURL('image/png') };
      setLiveImage(next, c);
      items()[i] = next;
      void preloadImages([next]).then(() => setLiveImage(next, null));
    }
    redraw();
    changed();
    syncUi();
  };
  const moveRing = (e: PointerEvent) => {
    if (tool !== 'erase' || (e.pointerType === 'touch' && !fingerDraws)) {
      ring.hidden = true;
      return;
    }
    const r = sheet.getBoundingClientRect();
    ring.hidden = false;
    ring.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px) translate(-50%, -50%)`;
  };

  // ---- text
  let editing: {
    ta: HTMLTextAreaElement;
    item: TextItem;
    index: number | null;
    prev: string;
    times: number[];
    before: Snapshot;
    orig: string;
  } | null = null;
  const placeTextarea = () => {
    if (!editing) return;
    const { ta, item } = editing;
    ta.style.left = `${item.x * k}px`;
    ta.style.top = `${item.y * k}px`;
    ta.style.width = `${item.w * k}px`;
    ta.style.font = `${item.size * k}px ${FONTS[item.font].css}`;
    ta.style.lineHeight = String(TEXT_LINE);
    ta.style.color = item.color;
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(ta.scrollHeight, item.size * TEXT_LINE * k)}px`;
  };
  const openText = (item: TextItem, index: number | null) => {
    commitText();
    const before = snap();
    if (index !== null) {
      items().splice(index, 1);
      redraw();
    }
    // The toolbar follows the text being edited.
    font = item.font;
    textSize = item.size;
    color = item.color;
    const ta = document.createElement('textarea');
    ta.className = 'text-edit';
    ta.value = item.text;
    ta.spellcheck = false;
    ta.placeholder = S.editor.textPlaceholder;
    sheet.append(ta);
    editing = { ta, item: { ...item }, index, prev: item.text, times: [...item.times], before, orig: JSON.stringify(item) };
    placeTextarea();
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.addEventListener('input', () => {
      if (!editing) return;
      const v = ta.value;
      const prev = editing.prev;
      let a = 0;
      while (a < prev.length && a < v.length && prev[a] === v[a]) a++;
      let b = 0;
      while (b < prev.length - a && b < v.length - a && prev[prev.length - 1 - b] === v[v.length - 1 - b]) b++;
      const now = clock();
      const inserted = Array.from({ length: v.length - a - b }, (_, i) => now + i * 40);
      editing.times.splice(a, prev.length - a - b, ...inserted);
      editing.prev = v;
      editing.item.text = v;
      placeTextarea();
    });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') commitText();
    });
    syncUi();
  };
  function commitText(): void {
    if (!editing) return;
    const { ta, item, index, times, before, orig } = editing;
    editing = null;
    ta.remove();
    const text = ta.value.replace(/\s+$/, '');
    const done: TextItem = { ...item, text, times: times.slice(0, text.length).sort((x, y) => x - y) };
    if (text.trim()) {
      if (index !== null) items().splice(index, 0, done);
      else items().push(done);
      if (JSON.stringify(done) !== orig) {
        pushUndo(before);
        changed();
      }
    } else if (index !== null) {
      pushUndo(before);
      changed();
    }
    redraw();
    syncUi();
  }
  /** Change font, size or colour of the text being typed, or the selected text. */
  const styleText = (patch: Partial<Pick<TextItem, 'font' | 'size' | 'color'>>, key: string, refocus = true) => {
    if (editing) {
      Object.assign(editing.item, patch);
      placeTextarea();
      if (refocus) editing.ta.focus({ preventScroll: true });
      return;
    }
    const it = selected !== null ? items()[selected] : undefined;
    if (tool === 'move' && it?.kind === 'text') {
      checkpoint(key);
      items()[selected!] = { ...it, ...patch };
      redraw();
      changed();
    }
  };
  const textAt = (x: number, y: number) => {
    const hit = hitTest(x, y, 'text');
    if (hit !== null) return openText(items()[hit] as TextItem, hit);
    const maxX = CANVAS_W - GUIDES.marginX;
    const left = Math.min(Math.max(x, GUIDES.marginX / 2), maxX - 200);
    resetClock();
    openText(
      { kind: 'text', x: left, y: Math.max(0, y - textSize * 0.7), w: maxX - left, font, size: textSize, color, text: '', times: [] },
      null,
    );
  };

  // ---- move / select
  const boxOf = (it: Item) => (it.kind === 'text' ? textBox(it) : it.kind === 'image' ? { x: it.x, y: it.y, w: it.w, h: it.h } : null);
  function hitTest(x: number, y: number, only?: 'text'): number | null {
    const list = items();
    const pad = 14 / k;
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if (only && it.kind !== only) continue;
      const b = boxOf(it);
      if (b && x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) return i;
    }
    return null;
  }
  function updateSelection(): void {
    const it = selected !== null ? items()[selected] : undefined;
    const b = it && boxOf(it);
    const show = !!b && tool === 'move';
    selectionEl.hidden = !show;
    selbar.hidden = !show || (gesture !== null && gesture.kind !== 'tap');
    if (!show) return;
    selectionEl.dataset.kind = it.kind;
    Object.assign(selectionEl.style, {
      left: `${b.x * k}px`, top: `${b.y * k}px`, width: `${b.w * k}px`, height: `${b.h * k}px`,
    });
    (selbar.querySelector('[data-act="edit-text"]') as HTMLElement).hidden = it.kind !== 'text';
    (selbar.querySelector('[data-act="to-back"]') as HTMLElement).hidden = selected === 0;
    (selbar.querySelector('[data-act="as-background"]') as HTMLElement).hidden = !(it.kind === 'image' && side === 'front');
    const above = b.y * k - 62;
    // Centred on the item, but never beyond the card's edges.
    const half = Math.min(selbar.offsetWidth, sheet.clientWidth) / 2;
    selbar.style.left = `${Math.max(half, Math.min(b.x * k + (b.w * k) / 2, sheet.clientWidth - half))}px`;
    selbar.style.top = `${above >= 4 ? above : (b.y + b.h) * k + 16}px`;
  }

  /** Keeps a moved item at least partly on the card and snaps it to the centre line. */
  const place = (it: ImageItem | TextItem, x: number, y: number) => {
    const b = boxOf(it)!;
    const keep = 60;
    x = Math.min(CANVAS_W - keep, Math.max(keep - b.w, x));
    y = Math.min(surface().h - keep, Math.max(keep - b.h, y));
    const snapX = Math.abs(x + b.w / 2 - CANVAS_W / 2) < 10 / k;
    if (snapX) x = CANVAS_W / 2 - b.w / 2;
    snapLine.hidden = !snapX;
    it.x = Math.round(x * 10) / 10;
    it.y = Math.round(y * 10) / 10;
  };

  // ---- pointer input: pen/mouse draw, fingers scroll (or draw, if enabled; two fingers scroll)
  type Gesture =
    | { kind: 'draw' }
    | { kind: 'erase'; id: number; run: EraseRun }
    | { kind: 'scroll'; id: number; y: number; t: number; v: number }
    | { kind: 'scroll2'; y: number }
    | { kind: 'tap'; id: number; x: number; y: number; touch: boolean }
    | { kind: 'drag'; id: number; index: number; sx: number; sy: number; orig: ImageItem | TextItem; before: Snapshot; moved: boolean }
    | { kind: 'resize'; id: number; index: number; corner: string; orig: ImageItem | TextItem; before: Snapshot }
    | { kind: 'pinch'; index: number; d0: number; orig: ImageItem | TextItem; before: Snapshot }
    | null;
  let gesture: Gesture = null;
  const touches = new Map<number, { x: number; y: number }>();
  const midY = () => [...touches.values()].reduce((a, b) => a + b.y, 0) / Math.max(1, touches.size);
  const spread = () => {
    const [a, b] = [...touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  let lastTap = { index: -1, t: 0 };
  let momentumRaf = 0;
  const stopMomentum = () => cancelAnimationFrame(momentumRaf);
  const momentum = (v0: number) => {
    let v = v0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = now - last;
      last = now;
      scroller.scrollTop -= v * dt;
      v *= Math.pow(0.95, dt / 16);
      if (Math.abs(v) > 0.02) momentumRaf = requestAnimationFrame(step);
    };
    if (Math.abs(v) > 0.1) momentumRaf = requestAnimationFrame(step);
  };
  /** While an item is moved, draw it live on top and everything else from the baked layer. */
  const liftItem = (index: number) => {
    sc.bakeAll(items().filter((_, i) => i !== index));
    liveItem = () => items()[index];
    requestDraw();
  };
  const dropItem = () => {
    liveItem = null;
    snapLine.hidden = true;
    redraw();
  };

  canvas.addEventListener('pointerdown', (e) => {
    const touch = e.pointerType === 'touch';
    if (touch) {
      // Palm rejection: ignore touches while/just after the Pencil is used, and big contacts.
      if (!fingerDraws && (drawId !== null || performance.now() - lastPenAt < 600 || e.width > 45)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size >= 2) {
        const g = gesture;
        if (g?.kind === 'drag' || g?.kind === 'pinch') {
          // Two fingers on a selected item: pinch to resize it.
          const it = items()[g.index] as ImageItem | TextItem;
          Object.assign(it, g.orig);
          gesture = { kind: 'pinch', index: g.index, d0: spread(), orig: structuredClone(g.orig), before: g.before };
          return;
        }
        if (g?.kind === 'draw') finishStroke(false);
        if (g?.kind === 'erase') void finishErase(g.run);
        gesture = { kind: 'scroll2', y: midY() };
        return;
      }
    }
    if (gesture) return;
    stopMomentum();
    rect = canvas.getBoundingClientRect();
    const pos = toLogical(e.clientX, e.clientY);
    const canDraw = !touch || fingerDraws;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (editing && tool === 'text') {
      // A tap outside the text being typed finishes it (and may start the next one).
      gesture = { kind: 'tap', id: e.pointerId, x: e.clientX, y: e.clientY, touch };
      return;
    }
    if (tool === 'pen' && canDraw) {
      e.preventDefault();
      gesture = { kind: 'draw' };
      startStroke(e);
      return;
    }
    if (tool === 'erase' && canDraw) {
      e.preventDefault();
      capture(canvas, e.pointerId);
      const run: EraseRun = { before: snap(), changed: false, lx: pos.x, ly: pos.y, images: new Map() };
      gesture = { kind: 'erase', id: e.pointerId, run };
      moveRing(e);
      eraseTo(run, pos.x, pos.y);
      return;
    }
    if (tool === 'text') {
      gesture = { kind: 'tap', id: e.pointerId, x: e.clientX, y: e.clientY, touch };
      return;
    }
    if (tool === 'move') {
      const hit = hitTest(pos.x, pos.y);
      if (hit !== null) {
        selected = hit;
        const it = items()[hit] as ImageItem | TextItem;
        gesture = { kind: 'drag', id: e.pointerId, index: hit, sx: pos.x, sy: pos.y, orig: structuredClone(it), before: snap(), moved: false };
        capture(canvas, e.pointerId);
        syncUi();
        return;
      }
      if (!touch) {
        selected = null;
        syncUi();
        return;
      }
      // A finger tap on empty space deselects; moving it scrolls.
      gesture = { kind: 'tap', id: e.pointerId, x: e.clientX, y: e.clientY, touch };
      return;
    }
    if (touch) gesture = { kind: 'scroll', id: e.pointerId, y: e.clientY, t: e.timeStamp, v: 0 };
  });

  const onMove = (e: PointerEvent) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture;
    if (!g) return;
    if (g.kind === 'draw' && e.pointerId === drawId) {
      if (e.pointerType === 'pen') lastPenAt = performance.now();
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      for (const ev of evs.length ? evs : [e]) addPoint(ev);
      requestDraw();
    } else if (g.kind === 'erase' && e.pointerId === g.id) {
      if (e.pointerType === 'pen') lastPenAt = performance.now();
      const pos = toLogical(e.clientX, e.clientY);
      eraseTo(g.run, pos.x, pos.y);
    } else if (g.kind === 'scroll' && e.pointerId === g.id) {
      const dy = e.clientY - g.y;
      scroller.scrollTop -= dy;
      g.v = 0.8 * (dy / Math.max(1, e.timeStamp - g.t)) + 0.2 * g.v;
      g.y = e.clientY;
      g.t = e.timeStamp;
    } else if (g.kind === 'scroll2') {
      const m = midY();
      scroller.scrollTop -= m - g.y;
      g.y = m;
    } else if (g.kind === 'tap' && e.pointerId === g.id) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8)
        gesture = g.touch ? { kind: 'scroll', id: g.id, y: e.clientY, t: e.timeStamp, v: 0 } : null;
    } else if (g.kind === 'drag' && e.pointerId === g.id) {
      const pos = toLogical(e.clientX, e.clientY);
      if (!g.moved && Math.hypot(pos.x - g.sx, pos.y - g.sy) * k < 4) return;
      if (!g.moved) {
        g.moved = true;
        liftItem(g.index);
      }
      place(items()[g.index] as ImageItem | TextItem, g.orig.x + pos.x - g.sx, g.orig.y + pos.y - g.sy);
      requestDraw();
    } else if (g.kind === 'resize' && e.pointerId === g.id) {
      rect = canvas.getBoundingClientRect();
      const pos = toLogical(e.clientX, e.clientY);
      const it = items()[g.index];
      const o = g.orig;
      if (it.kind === 'image' && o.kind === 'image') {
        // Keep the opposite corner where it is and the image's proportions.
        const ax = g.corner.includes('w') ? o.x + o.w : o.x;
        const ay = g.corner.includes('n') ? o.y + o.h : o.y;
        const s = Math.max(Math.abs(pos.x - ax) / o.w, Math.abs(pos.y - ay) / o.h);
        it.w = Math.max(60, Math.round(o.w * s));
        it.h = Math.round((it.w * o.h) / o.w);
        it.x = g.corner.includes('w') ? ax - it.w : ax;
        it.y = g.corner.includes('n') ? ay - it.h : ay;
      } else if (it.kind === 'text' && o.kind === 'text') {
        it.w = Math.max(120, Math.min(CANVAS_W - it.x, pos.x - o.x));
      }
      requestDraw();
    } else if (g.kind === 'pinch') {
      const s = spread() / Math.max(1, g.d0);
      const it = items()[g.index];
      const o = g.orig;
      if (it.kind === 'image' && o.kind === 'image') {
        it.w = Math.max(60, Math.min(CANVAS_W * 1.5, o.w * s));
        it.h = (it.w * o.h) / o.w;
        it.x = o.x + (o.w - it.w) / 2;
        it.y = o.y + (o.h - it.h) / 2;
      } else if (it.kind === 'text' && o.kind === 'text') {
        it.size = Math.round(Math.max(20, Math.min(200, o.size * s)));
      }
      requestDraw();
    }
  };
  canvas.addEventListener('pointermove', (e) => {
    moveRing(e);
    onMove(e);
  });
  canvas.addEventListener('pointerleave', () => {
    if (gesture?.kind !== 'erase') ring.hidden = true;
  });

  const onUp = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    const g = gesture;
    if (!g) return;
    if (g.kind === 'draw' && e.pointerId === drawId) {
      if (e.pointerType === 'pen') lastPenAt = performance.now();
      if (e.type === 'pointerup') addPoint(e);
      finishStroke(true);
      gesture = null;
    } else if (g.kind === 'erase' && e.pointerId === g.id) {
      if (e.pointerType === 'pen') lastPenAt = performance.now();
      gesture = null;
      if (e.pointerType === 'touch') ring.hidden = true;
      void finishErase(g.run);
    } else if (g.kind === 'scroll' && e.pointerId === g.id) {
      momentum(g.v);
      gesture = null;
    } else if (g.kind === 'scroll2') {
      if (touches.size === 0) gesture = null;
    } else if (g.kind === 'tap' && e.pointerId === g.id) {
      gesture = null;
      if (e.type !== 'pointerup') return;
      if (tool === 'move') {
        selected = null;
        syncUi();
        return;
      }
      if (editing) {
        const wasEmpty = !editing.ta.value.trim();
        commitText();
        if (!wasEmpty) return; // first tap only finishes the text
      }
      const pos = toLogical(e.clientX, e.clientY);
      textAt(pos.x, pos.y);
    } else if (g.kind === 'drag' && e.pointerId === g.id) {
      gesture = null;
      if (g.moved) {
        pushUndo(g.before);
        changed();
        dropItem();
      } else {
        // Double tap / double click on a text edits it.
        const now = performance.now();
        const it = items()[g.index];
        if (it?.kind === 'text' && lastTap.index === g.index && now - lastTap.t < 400) {
          tool = 'text';
          selected = null;
          openText(it, g.index);
        }
        lastTap = { index: g.index, t: now };
      }
      syncUi();
    } else if (g.kind === 'pinch') {
      if (touches.size === 0) {
        gesture = null;
        pushUndo(g.before);
        changed();
        redraw();
        syncUi();
      }
    }
  };
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // Corner handles of the selection.
  selectionEl.addEventListener('pointerdown', (e) => {
    const handle = (e.target as HTMLElement).closest<HTMLElement>('.handle');
    if (!handle || selected === null || gesture) return;
    e.preventDefault();
    e.stopPropagation();
    const it = items()[selected] as ImageItem | TextItem;
    gesture = { kind: 'resize', id: e.pointerId, index: selected, corner: handle.dataset.corner!, orig: structuredClone(it), before: snap() };
    capture(handle, e.pointerId);
    liftItem(selected);
    updateSelection();
  });
  selectionEl.addEventListener('pointermove', onMove);
  const endResize = (e: PointerEvent) => {
    const g = gesture;
    if (g?.kind !== 'resize' || e.pointerId !== g.id) return;
    gesture = null;
    pushUndo(g.before);
    changed();
    dropItem();
    syncUi();
  };
  selectionEl.addEventListener('pointerup', endResize);
  selectionEl.addEventListener('pointercancel', endResize);

  // Stop iOS from turning touches on the canvas into zoom, selection or the magnifier loupe.
  const block = (e: Event) => e.preventDefault();
  for (const t of [canvas, selectionEl]) {
    t.addEventListener('touchstart', block, { passive: false });
    t.addEventListener('touchmove', block, { passive: false });
    t.addEventListener('contextmenu', block);
  }

  // ---- toolbar
  // While typing, the toolbar and its menus must not take the focus away (that would close the keyboard).
  const bar = $('.bar');
  bar.addEventListener('mousedown', (e) => {
    if (editing && !(e.target as HTMLElement).closest('label')) e.preventDefault();
  });
  const menus = setupMenus(el, bar, {
    open(id) {
      if (id === 'designs') {
        buildDesigns();
        syncDesigns();
      }
      if (id === 'size' && tool === 'pen')
        el.querySelectorAll<HTMLElement>('[data-size]').forEach((b) => (b.querySelector('.sample')!.innerHTML = penSample(pen, Number(b.dataset.size))));
    },
    close: () => editing?.ta.focus({ preventScroll: true }),
  });
  el.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.side) return setSide(btn.dataset.side as SurfaceKind);
    if (btn.dataset.tool) setTool(btn.dataset.tool as Tool);
    if (btn.dataset.pen) pen = btn.dataset.pen as PenId;
    if (btn.dataset.format) setFormat(btn.dataset.format as CardFormat);
    if (btn.dataset.font) {
      font = btn.dataset.font as FontId;
      styleText({ font }, 'font');
    }
    if (btn.dataset.size) sizeMul = Number(btn.dataset.size);
    if (btn.dataset.tsize) {
      textSize = Number(btn.dataset.tsize);
      styleText({ size: textSize }, 'size');
    }
    if (btn.dataset.emode) eraseMode = btn.dataset.emode as EraseMode;
    if (btn.dataset.esize) eraseR = Number(btn.dataset.esize);
    if (btn.dataset.ink) setColor(btn.dataset.ink);
    if (btn.dataset.preset !== undefined) {
      const p = presetById(btn.dataset.preset || null);
      checkpoint();
      draft.front.preset = p?.id ?? null;
      draft.front.background = null;
      draft.front.layers = null;
      mountBg();
      if (p) setColor(p.ink);
      changed();
    }
    switch (btn.dataset.act) {
      case 'back':
        commitText();
        await flush();
        showList();
        return;
      case 'undo':
        undo();
        break;
      case 'redo':
        redo();
        break;
      case 'clear':
        commitText();
        if (items().length) {
          checkpoint();
          surface().items = [];
          selected = null;
          resetClock();
          redraw();
          changed();
        }
        break;
      case 'delete-item':
        deleteSelected();
        break;
      case 'edit-text': {
        const it = selected !== null ? items()[selected] : undefined;
        if (it?.kind === 'text') {
          const i = selected!;
          tool = 'text';
          selected = null;
          openText(it, i);
        }
        break;
      }
      case 'to-back':
        if (selected !== null && selected > 0) {
          checkpoint();
          const [it] = items().splice(selected, 1);
          items().unshift(it);
          selected = 0;
          redraw();
          changed();
        }
        break;
      case 'as-background': {
        const it = selected !== null ? items()[selected] : undefined;
        if (it?.kind === 'image' && side === 'front') {
          checkpoint();
          items().splice(selected!, 1);
          draft.front.background = it.src;
          draft.front.layers = null;
          selected = null;
          mountBg();
          redraw();
          changed();
        }
        break;
      }
      case 'text-done':
        commitText();
        break;
      case 'extend':
        checkpoint();
        surface().h = Math.min(MAX_H, surface().h + EXTEND_H);
        layout();
        changed();
        break;
      case 'shrink':
        if (canShrink()) {
          checkpoint();
          surface().h -= EXTEND_H;
          layout();
          changed();
        }
        break;
      case 'finger':
        fingerDraws = !fingerDraws;
        localStorage.setItem('hl-finger', fingerDraws ? '1' : '0');
        break;
      case 'choose-card':
        // On small screens the design button is inside "More", where nobody new would look for it.
        $('.lift[data-menu="designs"]').click();
        break;
      case 'bg-photo':
        $<HTMLInputElement>('.pick-bg').click();
        break;
      case 'image':
        $<HTMLInputElement>('.pick-image').click();
        break;
      case 'photo':
        if (draft.photo && confirm(S.editor.removeEndPhoto)) {
          draft.photo = null;
          changed();
        } else if (!draft.photo) $<HTMLInputElement>('.pick-photo').click();
        break;
      case 'preview':
        commitText();
        await flush();
        openPreview(draft);
        break;
      case 'save':
        commitText();
        // Without a name the message has to stay, so no refresh of the hint.
        if (!(await save(btn))) return;
        break;
    }
    syncUi();
  });

  function deleteSelected(): void {
    if (selected === null) return;
    checkpoint();
    items().splice(selected, 1);
    selected = null;
    redraw();
    changed();
    syncUi();
  }
  function setColor(c: string, refocus = true): void {
    color = c;
    styleText({ color: c }, 'color', refocus);
  }
  const picker = $<HTMLInputElement>('.inks input[type="color"]');
  picker.addEventListener('input', () => {
    // Not back to the text yet: moving the focus would close the system's colour picker.
    setColor(picker.value, false);
    syncUi();
  });
  picker.addEventListener('change', () => editing?.ta.focus({ preventScroll: true }));
  const pickFile = (sel: string, fn: (file: File) => Promise<void>) =>
    $<HTMLInputElement>(sel).addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (file) await fn(file);
      syncUi();
    });
  pickFile('.pick-image', async (file) => {
    commitText();
    const img = await readImage(file, 1400);
    // Fits on the page in both directions: a landscape front is only half as high.
    const s = Math.min(600 / img.w, (pageH(format()) - 80) / img.h);
    const w = img.w * s;
    const hgt = img.h * s;
    const viewMid = (scroller.getBoundingClientRect().top + scroller.clientHeight / 2 - sheet.getBoundingClientRect().top) / k;
    const item: ImageItem = {
      kind: 'image', src: img.src, w, h: hgt, x: (CANVAS_W - w) / 2,
      y: Math.round(Math.min(Math.max(0, viewMid - hgt / 2), surface().h - hgt)), t: clock(),
    };
    await preloadImages([item]);
    checkpoint();
    items().push(item);
    tool = 'move';
    selected = items().length - 1;
    redraw();
    changed();
  });
  pickFile('.pick-photo', async (file) => {
    draft.photo = (await readImage(file, 1600)).src;
    changed();
  });
  pickFile('.pick-bg', async (file) => {
    const src = (await readImage(file, 1600)).src;
    checkpoint();
    draft.front.background = src;
    draft.front.layers = null;
    mountBg();
    changed();
  });
  nameInput.addEventListener('input', () => {
    draft.name = nameInput.value;
    changed();
    if (nameInput.hasAttribute('aria-invalid')) syncUi();
  });

  // ---- keyboard (laptop)
  const onKey = (e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z' && !isTyping(e.target)) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      syncUi();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y' && !isTyping(e.target)) {
      e.preventDefault();
      redo();
      syncUi();
      return;
    }
    if (isTyping(e.target) || mod) return;
    if (e.key === 'Escape') {
      selected = null;
      syncUi();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected !== null && tool === 'move') {
      e.preventDefault();
      deleteSelected();
    } else if (e.key.startsWith('Arrow') && selected !== null && tool === 'move') {
      e.preventDefault();
      const it = items()[selected] as ImageItem | TextItem;
      const step = e.shiftKey ? 20 : 2;
      checkpoint('nudge');
      it.x += e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      it.y += e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      redraw();
      changed();
      updateSelection();
    } else {
      const t = ({ p: 'pen', t: 'text', e: 'erase', m: 'move', v: 'move' } as Record<string, Tool>)[e.key.toLowerCase()];
      if (t) {
        setTool(t);
        syncUi();
      }
    }
  };

  const save = async (btn: HTMLButtonElement) => {
    const name = nameInput.value.trim();
    if (!name) {
      scroller.scrollTop = 0;
      hintEl.textContent = S.editor.needName;
      nameInput.setAttribute('aria-invalid', 'true');
      nameInput.focus();
      return false;
    }
    draft.name = name;
    const input = { name, slug: draft.slug, w: CANVAS_W, format: format(), front: draft.front, back: draft.back, photo: draft.photo };
    btn.disabled = true;
    // Same width while saving, so nothing jumps and it never outgrows a small screen.
    btn.style.width = `${btn.offsetWidth}px`;
    btn.textContent = '…';
    btn.setAttribute('aria-label', S.editor.saving);
    try {
      let letter;
      try {
        letter = draft.savedId ? await store.update(draft.savedId, input) : await store.create(input);
      } catch (err) {
        // The saved letter was deleted meanwhile: make a new one.
        if (draft.savedId && String(err).includes('404')) letter = await store.create(input);
        else throw err;
      }
      draft.savedId = letter.id;
      draft.dirty = false;
      await flush();
      showSaved(store, name, letter.id);
    } catch (err) {
      alert(S.editor.saveFailed + String(err));
    } finally {
      btn.disabled = false;
      btn.style.width = '';
      btn.textContent = saveLabel();
      btn.removeAttribute('aria-label');
    }
    return true;
  };

  const onResize = () => layout();
  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onHide);
  teardown = () => {
    menus.destroy();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onHide);
    stopMomentum();
  };

  mountBg();
  resetClock();
  layout();
  syncUi();
}

// ---------------------------------------------------------------- preview: the real recipient page in a phone frame

function openPreview(draft: Draft): void {
  let sideways = formatOf(draft) === 'landscape';
  const ov = h(`
    <div class="overlay preview" role="dialog" aria-modal="true" aria-label="${S.editor.preview}">
      <div class="phone"><iframe title="${S.editor.preview}" src="${letterUrl(`draft:${draft.slug}`)}"></iframe></div>
      <div class="row">
        <button data-act="turn">${ICONS.turn}${S.preview.turn}</button>
        <button class="primary" data-act="close">${S.preview.close}</button>
      </div>
    </div>`);
  document.body.append(ov);
  const phone = ov.querySelector('.phone') as HTMLElement;
  const fit = () => {
    const [w, ht] = sideways ? [844, 390] : [390, 844];
    const s = Math.min(1, (innerHeight - 100) / ht, (innerWidth - 2 * PAGE_GUTTER) / w);
    // The scaled phone keeps its full-size box, so negative margins take the rest away.
    Object.assign(phone.style, {
      width: `${w}px`, height: `${ht}px`, transform: `scale(${s})`,
      margin: `${(-ht * (1 - s)) / 2}px ${(-w * (1 - s)) / 2}px`,
    });
  };
  fit();
  const close = () => {
    window.removeEventListener('resize', fit);
    document.removeEventListener('keydown', onKey, true);
    ov.remove();
  };
  // Capturing, so no key reaches the editor behind the preview.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    if (e.key !== 'Tab') e.stopPropagation();
  };
  window.addEventListener('resize', fit);
  document.addEventListener('keydown', onKey, true);
  const closeBtn = ov.querySelector<HTMLElement>('[data-act="close"]')!;
  closeBtn.addEventListener('click', close);
  ov.querySelector('[data-act="turn"]')!.addEventListener('click', () => {
    sideways = !sideways;
    fit();
  });
  closeBtn.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- boot

void (async () => {
  await handleDeleteLink();
  store = await letterStore();
  showList();
})();
