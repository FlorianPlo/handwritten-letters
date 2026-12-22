import '../base.css';
import './write.css';
import { slugify } from '../codes';
import {
  BACK_REPLAY, CANVAS_W, DEFAULT_INK, EXTEND_H, FONTS, GUIDES, INKS, MAX_H, PAGE_GUTTER, PAGE_H,
  SHEET_MAX_W, TEXT_LINE, TEXT_SIZES,
} from '../config';
import { cryptoAvailable } from '../crypto';
import { PENS, SIZES } from '../pens';
import { mountPreset, presetById, presetMarkup, PRESETS } from '../presets';
import { preloadImages, SurfaceCanvas, textBox } from '../render';
import { SITE } from '../site.config';
import {
  copyText, download, drafts, letterFile, letterStore, letterUrl, normalizeDraft,
  type Draft, type LetterStore,
} from '../store';
import { fmtDuration, S } from '../strings';
import { buildTimeline } from '../timeline';
import type { FontId, ImageItem, Item, LetterMeta, PenId, Point, StrokeItem, Surface, SurfaceKind, TextItem } from '../types';

const app = document.getElementById('app')!;
let store: LetterStore;

function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const emptySurface = (): Surface => ({ h: PAGE_H, items: [], preset: null });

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
  slug: string;
  name: string;
  draft?: Draft;
  saved?: LetterMeta;
}

async function showList(): Promise<void> {
  clearView();
  const local = await drafts.all();
  const mirrored = await store.listDrafts().catch(() => [] as Draft[]);
  const saved = await store.list().catch(() => [] as LetterMeta[]);

  const rows = new Map<string, Row>();
  for (const name of SITE.recipients) rows.set(slugify(name), { slug: slugify(name), name });
  for (const d of [...mirrored, ...local]) {
    const prev = rows.get(d.slug);
    if (prev?.draft && prev.draft.updatedAt > d.updatedAt) continue;
    rows.set(d.slug, { ...prev, slug: d.slug, name: d.name || prev?.name || d.slug, draft: d });
  }
  for (const m of saved) {
    const r = rows.get(m.slug);
    if (r?.draft?.savedId && r.draft.savedId !== m.id) continue;
    rows.set(m.slug, { ...r, slug: m.slug, name: r?.name ?? m.name, saved: m });
  }

  const el = h(`
    <div class="page list">
      <header>
        <h1>${S.list.title}</h1>
        <a class="muted" href="../">${S.home.title}</a>
      </header>
      <p class="muted mode">${store.mode === 'server' ? S.list.modeServer : S.list.modeBrowser}</p>
      <ul></ul>
      <form class="add">
        <input type="text" placeholder="${S.list.newName}" required />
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
    let status = S.list.empty;
    if (r.saved) status = r.draft?.dirty ? S.list.changed : S.list.saved;
    else if (n) status = S.list.draft(n);
    const li = h(`
      <li class="${r.saved ? 'is-saved' : n ? 'is-draft' : ''}">
        <button class="name" data-act="open">${esc(r.name)}</button>
        <span class="status">${status}</span>
        <span class="actions">
          ${r.saved ? `<button data-act="copy">${S.list.copy}</button><a class="button" href="${letterUrl(r.saved.id)}" target="_blank" rel="noopener">${S.list.open}</a>` : ''}
          ${r.saved && store.mode === 'browser' && cryptoAvailable() ? `<button data-act="file">${S.list.download}</button>` : ''}
          ${r.saved || n ? `<button class="ghost" data-act="remove">${S.list.remove}</button>` : ''}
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
      if (act === 'file' && r.saved) {
        const f = await letterFile(await store.get(r.saved.id));
        download(f.name, f.content);
      }
      if (act === 'remove' && confirm(S.list.confirmRemove(r.name))) {
        if (r.saved) await store.remove(r.saved.id);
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
    if (name) openEditor(slugify(name), name);
  });
  el.querySelector('[data-act="backup"]')!.addEventListener('click', async () => {
    const all = await drafts.all();
    const letters = await Promise.all((await store.list()).map((m) => store.get(m.id)));
    download(`letters-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ drafts: all, letters }));
  });
  el.querySelector('footer input[type="file"]')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const data = JSON.parse(await file.text()) as { drafts?: Draft[] };
    for (const d of data.drafts ?? []) await drafts.put(normalizeDraft(d));
    alert(S.list.imported(data.drafts?.length ?? 0));
    showList();
  });
  app.append(el);
}

// ---------------------------------------------------------------- editor

async function openEditor(slug: string, name: string, savedId?: string): Promise<void> {
  let draft = await drafts.get(slug);
  const mirrored = (await store.listDrafts().catch(() => [] as Draft[])).find((d) => d.slug === slug);
  if (mirrored && (!draft || mirrored.updatedAt > draft.updatedAt)) draft = mirrored;
  if (!draft && savedId) {
    try {
      const l = await store.get(savedId);
      draft = { slug, name: l.name, front: l.front, back: l.back, photo: l.photo, savedId: l.id, dirty: false, updatedAt: Date.now() };
    } catch {
      /* start empty */
    }
  }
  draft ??= { slug, name, front: emptySurface(), back: emptySurface(), photo: null, savedId: null, dirty: false, updatedAt: Date.now() };
  await preloadImages([...draft.front.items, ...draft.back.items]);
  showEditor(draft);
}

type Tool = 'pen' | 'text' | 'move';

function showEditor(draft: Draft): void {
  clearView();
  let side: SurfaceKind = draft.back.items.length || draft.front.items.length ? 'back' : 'front';
  let tool: Tool = 'pen';
  let pen: PenId = 'fountain';
  let sizeMul = 1;
  let color: string = DEFAULT_INK;
  let font: FontId = 'hand';
  let textSize: number = TEXT_SIZES[1].size;
  let fingerDraws = localStorage.getItem('hl-finger') === '1';
  let selected: number | null = null;
  let showDesigns = false;

  const el = h(`
    <div class="editor">
      <header class="bar">
        <div class="row">
          <button class="ghost" data-act="back">${S.editor.back}</button>
          <input type="text" class="name" placeholder="${S.editor.namePlaceholder}" value="${esc(draft.name)}" />
          <div class="seg sides">
            <button data-side="front">${S.editor.front}</button>
            <button data-side="back">${S.editor.backSide}</button>
          </div>
          <span class="spacer"></span>
          <button data-act="preview">${S.editor.preview}</button>
          <button class="primary" data-act="save">${S.editor.save}</button>
        </div>
        <div class="row tools">
          <div class="seg">
            ${(['pen', 'text', 'move'] as Tool[]).map((t) => `<button data-tool="${t}">${S.editor.tools[t]}</button>`).join('')}
          </div>
          <div class="group" data-for="pen">
            <div class="seg">${(Object.keys(PENS) as PenId[]).map((id) => `<button data-pen="${id}">${S.pens[id]}</button>`).join('')}</div>
            <div class="seg">${SIZES.map((s) => `<button data-size="${s.mul}">${s.label}</button>`).join('')}</div>
          </div>
          <div class="group" data-for="text">
            <select class="font">${(Object.keys(FONTS) as FontId[]).map((f) => `<option value="${f}">${S.fonts[f]}</option>`).join('')}</select>
            <div class="seg">${TEXT_SIZES.map((s) => `<button data-tsize="${s.size}">${s.label}</button>`).join('')}</div>
          </div>
          <div class="group" data-for="move">
            <button data-act="delete-item">${S.editor.deleteItem}</button>
          </div>
          <div class="inks">
            ${INKS.map((i) => `<button data-ink="${i.color}" title="${S.inks[i.id]}" aria-label="${S.inks[i.id]}" style="--c:${i.color}"></button>`).join('')}
            <label class="custom" title="${S.inks.custom}"><input type="color" value="#1b2a4a" aria-label="${S.inks.custom}" /></label>
          </div>
          <button data-act="image">${S.editor.image}</button>
          <button data-act="designs" data-only="front">${S.editor.design}</button>
          <button data-act="shrink" data-only="back">${S.editor.shrink}</button>
          <button data-act="extend" data-only="back">${S.editor.extend}</button>
          <button data-act="photo" data-only="back">${S.editor.endPhoto}</button>
          <button data-act="undo">${S.editor.undo}</button>
          <button data-act="clear">${S.editor.clear}</button>
          <label class="toggle"><input type="checkbox" class="finger" /> ${S.editor.fingerDraws}</label>
        </div>
        <div class="designs" hidden>
          <button data-preset="" class="thumb plain"><span></span>${S.presets.plain}</button>
          ${PRESETS.map((p) => `<button data-preset="${p.id}" class="thumb"><span>${presetMarkup(p.id, false)}</span>${S.presets[p.id]}</button>`).join('')}
        </div>
      </header>
      <main class="scroller">
        <p class="hint"></p>
        <div class="sheet">
          <div class="preset-layer"></div>
          <div class="guides"></div>
          <canvas></canvas>
          <div class="selection" hidden><span class="handle"></span></div>
        </div>
        <p class="status muted"></p>
      </main>
      <input type="file" accept="image/*" class="pick-image" hidden />
      <input type="file" accept="image/*" class="pick-photo" hidden />
    </div>`);
  app.append(el);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector(sel) as T;
  const scroller = $('.scroller');
  const sheet = $('.sheet');
  const presetLayer = $('.preset-layer');
  const canvas = $<HTMLCanvasElement>('canvas');
  const selectionEl = $('.selection');
  const statusEl = $('.status');
  const hintEl = $('.hint');
  const nameInput = $<HTMLInputElement>('input.name');
  const sc = new SurfaceCanvas(canvas);
  const surface = () => draft[side];
  const items = () => surface().items;

  // ---- persistence
  let saveTimer = 0;
  let syncTimer = 0;
  let synced = store.mode === 'server';
  const syncToServer = async () => {
    clearTimeout(syncTimer);
    if (store.mode !== 'server') return;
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
    sheet.style.setProperty('--page', `${PAGE_H * k}px`);
    if (editing) placeTextarea(editing.ta, editing.item);
    updateSelection();
  };
  const redraw = () => {
    sc.bakeAll(items());
    sc.frame();
  };

  const syncUi = () => {
    const mark = (sel: string, on: (b: HTMLElement) => boolean) =>
      el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.classList.toggle('on', on(b)));
    mark('[data-side]', (b) => b.dataset.side === side);
    mark('[data-tool]', (b) => b.dataset.tool === tool);
    mark('[data-pen]', (b) => b.dataset.pen === pen);
    mark('[data-size]', (b) => Number(b.dataset.size) === sizeMul);
    mark('[data-tsize]', (b) => Number(b.dataset.tsize) === textSize);
    mark('[data-ink]', (b) => b.dataset.ink === color);
    mark('[data-preset]', (b) => (b.dataset.preset || null) === (draft.front.preset ?? null));
    $('.inks .custom').classList.toggle('on', !INKS.some((i) => i.color === color));
    $<HTMLInputElement>('.inks input[type="color"]').value = color;
    $<HTMLSelectElement>('select.font').value = font;
    el.querySelectorAll<HTMLElement>('[data-for]').forEach((g) => (g.hidden = g.dataset.for !== tool));
    el.querySelectorAll<HTMLElement>('[data-only]').forEach((b) => (b.hidden = b.dataset.only !== side));
    $('.designs').hidden = !(showDesigns && side === 'front');
    $<HTMLButtonElement>('[data-act="designs"]').classList.toggle('on', showDesigns);
    $<HTMLButtonElement>('[data-act="extend"]').disabled = surface().h >= MAX_H;
    $<HTMLButtonElement>('[data-act="shrink"]').disabled = !canShrink();
    $<HTMLButtonElement>('[data-act="undo"]').disabled = items().length === 0;
    $<HTMLButtonElement>('[data-act="delete-item"]').disabled = selected === null;
    $('[data-act="photo"]').textContent = draft.photo ? S.editor.endPhotoSet : S.editor.endPhoto;
    $<HTMLInputElement>('input.finger').checked = fingerDraws;
    sheet.dataset.side = side;
    sheet.dataset.tool = tool;
    sheet.dataset.dark = String(side === 'front' && !!presetById(draft.front.preset)?.dark);
    hintEl.textContent = tool === 'text' ? S.editor.textHint : side === 'front' ? S.editor.frontHint : S.editor.backHint;
    statusEl.textContent = statusText();
    updateSelection();
  };

  const canShrink = () => {
    const s = surface();
    const newH = s.h - EXTEND_H;
    if (newH < PAGE_H) return false;
    return s.items.every((it) =>
      it.kind === 'stroke' ? it.points.every((p) => p[1] < newH) : it.kind === 'text' ? textBox(it).y < newH : it.y + it.h < newH,
    );
  };

  const setSide = (s: SurfaceKind) => {
    commitText();
    selected = null;
    side = s;
    mountPreset(presetLayer, side === 'front' ? draft.front.preset : null);
    resetClock();
    layout();
    syncUi();
    scroller.scrollTop = 0;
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
  const requestDraw = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      sc.frame(current ?? undefined, current?.points.length);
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
    const pt: Point = [Math.round(x * 10) / 10, Math.round(y * 10) / 10, t, Math.round(p * 100) / 100];
    pts.push(pt);
  };
  const startStroke = (e: PointerEvent) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* drawing works without capture */
    }
    drawId = e.pointerId;
    rect = canvas.getBoundingClientRect();
    current = { kind: 'stroke', pen, size: Math.round(PENS[pen].size * sizeMul * 10) / 10, color, points: [] };
    addPoint(e);
    requestDraw();
  };
  const finishStroke = (keep: boolean) => {
    if (current && keep && current.points.length) {
      items().push(current);
      sc.bake(current);
      changed();
    }
    current = null;
    drawId = null;
    sc.frame();
    syncUi();
  };

  // ---- text
  let editing: { ta: HTMLTextAreaElement; item: TextItem; index: number | null; prev: string; times: number[] } | null = null;
  const placeTextarea = (ta: HTMLTextAreaElement, item: TextItem) => {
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
    if (index !== null) {
      items().splice(index, 1);
      redraw();
    }
    const ta = document.createElement('textarea');
    ta.className = 'text-edit';
    ta.value = item.text;
    ta.spellcheck = false;
    sheet.append(ta);
    editing = { ta, item, index, prev: item.text, times: [...item.times] };
    placeTextarea(ta, item);
    ta.focus();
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
      placeTextarea(ta, { ...item, text: v });
    });
    ta.addEventListener('blur', () => commitText());
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') ta.blur();
    });
  };
  function commitText(): void {
    if (!editing) return;
    const { ta, item, index, times } = editing;
    editing = null;
    ta.remove();
    if (ta.value.trim()) {
      const done: TextItem = { ...item, text: ta.value, times: times.slice(0, ta.value.length).sort((x, y) => x - y) };
      if (index !== null) items().splice(index, 0, done);
      else items().push(done);
      changed();
    } else if (index !== null) changed();
    redraw();
    syncUi();
  }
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
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if (only && it.kind !== only) continue;
      const b = boxOf(it);
      if (b && x >= b.x - 10 && x <= b.x + b.w + 10 && y >= b.y - 10 && y <= b.y + b.h + 10) return i;
    }
    return null;
  }
  function updateSelection(): void {
    const it = selected !== null ? items()[selected] : undefined;
    const b = it && boxOf(it);
    selectionEl.hidden = !b || tool !== 'move';
    if (!b) return;
    Object.assign(selectionEl.style, {
      left: `${b.x * k}px`, top: `${b.y * k}px`, width: `${b.w * k}px`, height: `${b.h * k}px`,
    });
  }

  // ---- pointer input: pen/mouse draw, fingers scroll (or draw, if enabled; two fingers scroll)
  type Gesture =
    | { kind: 'draw' }
    | { kind: 'scroll'; id: number; y: number; t: number; v: number }
    | { kind: 'scroll2'; y: number }
    | { kind: 'tap'; id: number; x: number; y: number; touch: boolean }
    | { kind: 'drag'; id: number; index: number; sx: number; sy: number; orig: Item; resize: boolean }
    | null;
  let gesture: Gesture = null;
  const touches = new Map<number, number>(); // pointerId → clientY
  const midY = () => [...touches.values()].reduce((a, b) => a + b, 0) / Math.max(1, touches.size);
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

  canvas.addEventListener('pointerdown', (e) => {
    const touch = e.pointerType === 'touch';
    if (touch) {
      // Palm rejection: ignore touches while/just after the Pencil is used, and big contacts.
      if (!fingerDraws && (drawId !== null || performance.now() - lastPenAt < 600 || e.width > 45)) return;
      touches.set(e.pointerId, e.clientY);
      if (touches.size >= 2) {
        if (gesture?.kind === 'draw') finishStroke(false);
        gesture = { kind: 'scroll2', y: midY() };
        return;
      }
    }
    if (gesture) return;
    stopMomentum();
    rect = canvas.getBoundingClientRect();
    const pos = toLogical(e.clientX, e.clientY);
    const canDraw = !touch || fingerDraws;

    if (tool === 'pen' && canDraw) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      gesture = { kind: 'draw' };
      startStroke(e);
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
        const b = boxOf(items()[hit])!;
        const nearHandle = Math.hypot(pos.x - (b.x + b.w), pos.y - (b.y + b.h)) < 36 / k;
        gesture = { kind: 'drag', id: e.pointerId, index: hit, sx: pos.x, sy: pos.y, orig: structuredClone(items()[hit]), resize: nearHandle };
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        syncUi();
        return;
      }
      if (!touch) {
        selected = null;
        syncUi();
        return;
      }
    }
    if (touch) gesture = { kind: 'scroll', id: e.pointerId, y: e.clientY, t: e.timeStamp, v: 0 };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e.clientY);
    const g = gesture;
    if (!g) return;
    if (g.kind === 'draw' && e.pointerId === drawId) {
      if (e.pointerType === 'pen') lastPenAt = performance.now();
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      for (const ev of evs.length ? evs : [e]) addPoint(ev);
      requestDraw();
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
      const dx = pos.x - g.sx;
      const dy = pos.y - g.sy;
      const it = items()[g.index];
      const o = g.orig;
      if (it.kind === 'image' && o.kind === 'image') {
        if (g.resize) {
          it.w = Math.max(80, o.w + dx);
          it.h = (it.w * o.h) / o.w;
        } else {
          it.x = o.x + dx;
          it.y = o.y + dy;
        }
      } else if (it.kind === 'text' && o.kind === 'text') {
        if (g.resize) it.w = Math.max(120, o.w + dx);
        else {
          it.x = o.x + dx;
          it.y = o.y + dy;
        }
      }
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          redraw();
          updateSelection();
        });
      }
    }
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
    } else if (g.kind === 'scroll' && e.pointerId === g.id) {
      momentum(g.v);
      gesture = null;
    } else if (g.kind === 'scroll2') {
      if (touches.size === 0) gesture = null;
    } else if (g.kind === 'tap' && e.pointerId === g.id) {
      gesture = null;
      if (e.type === 'pointerup') {
        const pos = toLogical(e.clientX, e.clientY);
        textAt(pos.x, pos.y);
      }
    } else if (g.kind === 'drag' && e.pointerId === g.id) {
      gesture = null;
      changed();
      redraw();
      syncUi();
    }
  };
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  // Stop iOS from turning touches on the canvas into zoom, selection or the magnifier loupe.
  const block = (e: Event) => e.preventDefault();
  canvas.addEventListener('touchstart', block, { passive: false });
  canvas.addEventListener('touchmove', block, { passive: false });
  canvas.addEventListener('contextmenu', block);

  // ---- toolbar
  el.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.side) return setSide(btn.dataset.side as SurfaceKind);
    if (btn.dataset.tool) {
      commitText();
      tool = btn.dataset.tool as Tool;
      if (tool !== 'move') selected = null;
    }
    if (btn.dataset.pen) pen = btn.dataset.pen as PenId;
    if (btn.dataset.size) sizeMul = Number(btn.dataset.size);
    if (btn.dataset.tsize) textSize = Number(btn.dataset.tsize);
    if (btn.dataset.ink) setColor(btn.dataset.ink);
    if (btn.dataset.preset !== undefined) {
      const p = presetById(btn.dataset.preset || null);
      draft.front.preset = p?.id ?? null;
      mountPreset(presetLayer, draft.front.preset);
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
        commitText();
        if (current) break;
        items().pop();
        selected = null;
        redraw();
        changed();
        break;
      case 'clear': {
        commitText();
        const label = side === 'front' ? S.editor.front : S.editor.backSide;
        if (items().length && confirm(S.editor.confirmClear(label))) {
          surface().items = [];
          selected = null;
          resetClock();
          redraw();
          changed();
        }
        break;
      }
      case 'delete-item':
        if (selected !== null) {
          items().splice(selected, 1);
          selected = null;
          redraw();
          changed();
        }
        break;
      case 'extend':
        surface().h = Math.min(MAX_H, surface().h + EXTEND_H);
        layout();
        changed();
        break;
      case 'shrink':
        if (canShrink()) {
          surface().h -= EXTEND_H;
          layout();
          changed();
        }
        break;
      case 'designs':
        showDesigns = !showDesigns;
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
        await save(btn);
        break;
    }
    syncUi();
  });

  function setColor(c: string): void {
    color = c;
    const it = selected !== null ? items()[selected] : undefined;
    if (tool === 'move' && it?.kind === 'text') {
      it.color = c;
      redraw();
      changed();
    }
  }
  $<HTMLInputElement>('.inks input[type="color"]').addEventListener('input', (e) => {
    setColor((e.target as HTMLInputElement).value);
    syncUi();
  });
  $<HTMLSelectElement>('select.font').addEventListener('change', (e) => {
    font = (e.target as HTMLSelectElement).value as FontId;
  });
  $<HTMLInputElement>('input.finger').addEventListener('change', (e) => {
    fingerDraws = (e.target as HTMLInputElement).checked;
    localStorage.setItem('hl-finger', fingerDraws ? '1' : '0');
  });
  $<HTMLInputElement>('.pick-image').addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const img = await readImage(file, 1400);
    const w = Math.min(600, CANVAS_W - 2 * GUIDES.marginX);
    const hgt = (w * img.h) / img.w;
    const viewMid = (scroller.getBoundingClientRect().top + scroller.clientHeight / 2 - sheet.getBoundingClientRect().top) / k;
    const item: ImageItem = {
      kind: 'image', src: img.src, w, h: hgt, x: (CANVAS_W - w) / 2,
      y: Math.min(Math.max(0, viewMid - hgt / 2), surface().h - hgt), t: clock(),
    };
    await preloadImages([item]);
    items().push(item);
    tool = 'move';
    selected = items().length - 1;
    redraw();
    changed();
    syncUi();
  });
  $<HTMLInputElement>('.pick-photo').addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    draft.photo = (await readImage(file, 1600)).src;
    changed();
    syncUi();
  });
  nameInput.addEventListener('input', () => {
    draft.name = nameInput.value;
    changed();
  });

  const save = async (btn: HTMLButtonElement) => {
    const name = nameInput.value.trim();
    if (!name) {
      alert(S.editor.needName);
      nameInput.focus();
      return;
    }
    draft.name = name;
    const input = { name, slug: draft.slug, w: CANVAS_W, front: draft.front, back: draft.back, photo: draft.photo };
    btn.disabled = true;
    btn.textContent = S.editor.saving;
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
      showSaved(name, letter.id);
    } catch (err) {
      alert(S.editor.saveFailed + String(err));
    } finally {
      btn.disabled = false;
      btn.textContent = S.editor.save;
    }
  };

  const onResize = () => layout();
  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush();
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onHide);
  teardown = () => {
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onHide);
    stopMomentum();
  };

  mountPreset(presetLayer, side === 'front' ? draft.front.preset : null);
  resetClock();
  layout();
  syncUi();
}

// ---------------------------------------------------------------- preview: the real recipient page in a phone frame

function openPreview(draft: Draft): void {
  const ov = h(`
    <div class="overlay">
      <div class="phone"><iframe title="Preview" src="${letterUrl(`draft:${draft.slug}`)}"></iframe></div>
      <button class="primary close">${S.preview.close}</button>
    </div>`);
  document.body.append(ov);
  const phone = ov.querySelector('.phone') as HTMLElement;
  const fit = () => {
    const s = Math.min(1, (innerHeight - 110) / 844, (innerWidth - 2 * PAGE_GUTTER) / 390);
    phone.style.transform = `scale(${s})`;
    phone.style.marginBottom = `${-844 * (1 - s)}px`;
  };
  fit();
  window.addEventListener('resize', fit);
  ov.querySelector('.close')!.addEventListener('click', () => {
    window.removeEventListener('resize', fit);
    ov.remove();
  });
}

// ---------------------------------------------------------------- saved dialog

function showSaved(name: string, id: string): void {
  const url = letterUrl(id);
  const browser = store.mode === 'browser';
  const ov = h(`
    <div class="overlay">
      <div class="dialog">
        <h2>${esc(S.saved.title(name))}</h2>
        <input type="text" readonly value="${esc(url)}" />
        <div class="row">
          <button data-act="copy">${S.saved.copy}</button>
          ${'share' in navigator ? `<button data-act="share">${S.saved.share}</button>` : ''}
          <a class="button" href="${esc(url)}" target="_blank" rel="noopener">${S.saved.open}</a>
          <span class="spacer"></span>
          <button class="primary" data-act="done">${S.saved.done}</button>
        </div>
        <p class="muted">${browser ? S.saved.browserNote : S.saved.serverNote}</p>
        ${browser ? (cryptoAvailable() ? `<button data-act="file">${S.saved.download}</button>` : `<p class="muted">${S.saved.noCrypto}</p>`) : ''}
      </div>
    </div>`);
  document.body.append(ov);
  const input = ov.querySelector('input')!;
  input.addEventListener('focus', () => input.select());
  ov.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (btn?.dataset.act === 'copy' && (await copyText(url))) btn.textContent = S.list.copied;
    if (btn?.dataset.act === 'share') navigator.share({ url }).catch(() => {});
    if (btn?.dataset.act === 'file') {
      const f = await letterFile(await store.get(id));
      download(f.name, f.content);
    }
    if (btn?.dataset.act === 'done') ov.remove();
  });
}

// ---------------------------------------------------------------- boot

void (async () => {
  store = await letterStore();
  showList();
})();
