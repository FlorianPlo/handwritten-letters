import '../base.css';
import './write.css';
import { api, auth, AuthError, copyText, letterUrl, localLetterUrl } from '../api';
import {
  BACK_REPLAY, CANVAS_W, DEFAULT_INK, EXTEND_H, FRONT_REPLAY, GUIDES, INKS, MAX_H, PAGE_H,
} from '../config';
import { FRIENDS, slugify } from '../friends';
import { PENS, SIZES } from '../pens';
import { Player } from '../player';
import { SurfaceCanvas } from '../render';
import { fmtDuration, S } from '../strings';
import { buildTimeline } from '../timeline';
import type { LetterInput, LetterMeta, PenId, Point, Stroke, Surface, SurfaceKind } from '../types';
import { drafts, type Draft } from './drafts';

const app = document.getElementById('app')!;

function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const emptySurface = (): Surface => ({ h: PAGE_H, strokes: [] });

let teardown: (() => void) | null = null;
function clearView(): void {
  teardown?.();
  teardown = null;
  app.innerHTML = '';
}

// ---------------------------------------------------------------- login

function showLogin(error = ''): void {
  clearView();
  const el = h(`
    <form class="login">
      <h1>${S.login.title}</h1>
      <input type="password" name="pw" placeholder="${S.login.password}" autocomplete="current-password" required />
      <button class="primary">${S.login.submit}</button>
      <p class="error">${esc(error)}</p>
    </form>`);
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    auth.set((el.querySelector('input') as HTMLInputElement).value);
    try {
      await api.list();
      showList();
    } catch (err) {
      if (err instanceof AuthError) {
        auth.clear();
        showLogin(S.login.wrong);
      } else showList();
    }
  });
  app.append(el);
  (el.querySelector('input') as HTMLInputElement).focus();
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
  let server: LetterMeta[] = [];
  let offline = false;
  try {
    server = await api.list();
  } catch (err) {
    if (err instanceof AuthError) return showLogin();
    offline = true;
  }

  const rows = new Map<string, Row>();
  for (const name of FRIENDS) rows.set(slugify(name), { slug: slugify(name), name });
  const serverDrafts = offline ? [] : await api.listDrafts().catch(() => [] as Draft[]);
  for (const d of serverDrafts) rows.set(d.slug, { ...rows.get(d.slug), slug: d.slug, name: d.name, draft: d });
  for (const d of local) rows.set(d.slug, { ...rows.get(d.slug), slug: d.slug, name: d.name, draft: d });
  for (const m of server) {
    const r = rows.get(m.slug);
    // If the draft points at a specific saved id, keep that one.
    if (r?.draft?.savedId && r.draft.savedId !== m.id) continue;
    rows.set(m.slug, { ...r, slug: m.slug, name: r?.name ?? m.name, saved: m });
  }

  const el = h(`
    <div class="list">
      <header>
        <h1>${S.list.title}</h1>
        <button class="ghost" data-act="logout">${S.list.logout}</button>
      </header>
      ${offline ? `<p class="banner">${S.list.offline}</p>` : ''}
      <ul></ul>
      <form class="add">
        <input type="text" placeholder="${S.list.newName}" required />
        <button>${S.list.add}</button>
      </form>
    </div>`);
  const ul = el.querySelector('ul')!;

  for (const r of rows.values()) {
    const n = r.draft ? r.draft.front.strokes.length + r.draft.back.strokes.length : 0;
    let status = S.list.empty;
    if (r.saved) status = r.draft?.dirty ? S.list.changed : S.list.saved;
    else if (n) status = S.list.draft(n);
    const li = h(`
      <li class="${r.saved ? 'is-saved' : n ? 'is-draft' : ''}">
        <button class="name" data-act="open">${esc(r.name)}</button>
        <span class="status">${status}</span>
        <span class="actions">
          ${r.saved ? `<button data-act="copy">${S.list.copy}</button>` : ''}
          ${r.saved || n ? `<button class="ghost" data-act="remove">${S.list.remove}</button>` : ''}
        </span>
      </li>`);
    li.addEventListener('click', async (e) => {
      const act = (e.target as HTMLElement).closest('button')?.dataset.act;
      if (act === 'open') openEditor(r.slug, r.name, r.saved?.id);
      if (act === 'copy' && r.saved) {
        const btn = e.target as HTMLButtonElement;
        if (await copyText(letterUrl(r.saved.id))) btn.textContent = S.list.copied;
        else prompt('Link', letterUrl(r.saved.id));
      }
      if (act === 'remove' && confirm(S.list.confirmRemove(r.name))) {
        if (r.saved) await api.remove(r.saved.id);
        await api.removeDraft(r.slug).catch(() => {});
        await drafts.remove(r.slug);
        showList();
      }
    });
    ul.append(li);
  }

  el.querySelector('[data-act="logout"]')!.addEventListener('click', () => {
    auth.clear();
    showLogin();
  });
  el.querySelector('form.add')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (el.querySelector('form.add input') as HTMLInputElement).value.trim();
    if (name) openEditor(slugify(name), name);
  });
  app.append(el);
}

// ---------------------------------------------------------------- editor

async function openEditor(slug: string, name: string, savedId?: string): Promise<void> {
  let draft = await drafts.get(slug);
  if (!draft) draft = await api.getDraft(slug).catch(() => undefined);
  if (!draft && savedId) {
    try {
      const l = await api.get(savedId);
      draft = { slug, name: l.name, front: l.front, back: l.back, savedId: l.id, dirty: false, updatedAt: Date.now() };
    } catch {
      /* start empty */
    }
  }
  draft ??= { slug, name, front: emptySurface(), back: emptySurface(), savedId: null, dirty: false, updatedAt: Date.now() };
  showEditor(draft);
}

function showEditor(draft: Draft): void {
  clearView();
  let side: SurfaceKind = draft.back.strokes.length || draft.front.strokes.length ? 'back' : 'front';
  let pen: PenId = 'fueller';
  let sizeMul = 1;
  let color: string = DEFAULT_INK;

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
          <div class="seg pens">
            ${(Object.keys(PENS) as PenId[]).map((id) => `<button data-pen="${id}">${PENS[id].label}</button>`).join('')}
          </div>
          <div class="seg sizes">
            ${SIZES.map((s) => `<button data-size="${s.mul}">${s.label}</button>`).join('')}
          </div>
          <div class="inks">
            ${INKS.map((i) => `<button data-ink="${i.color}" title="${S.inks[i.id]}" style="--c:${i.color}"></button>`).join('')}
          </div>
          <span class="spacer"></span>
          <button data-act="shrink">${S.editor.shrink}</button>
          <button data-act="extend">${S.editor.extend}</button>
          <button data-act="undo">${S.editor.undo}</button>
          <button data-act="clear">${S.editor.clear}</button>
        </div>
      </header>
      <main class="scroller">
        <p class="hint"></p>
        <div class="sheet">
          <div class="guides"></div>
          <canvas></canvas>
        </div>
        <p class="status muted"></p>
      </main>
    </div>`);
  app.append(el);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector(sel) as T;
  const scroller = $('.scroller');
  const sheet = $('.sheet');
  const guides = $('.guides');
  const canvas = $<HTMLCanvasElement>('canvas');
  const statusEl = $('.status');
  const hintEl = $('.hint');
  const nameInput = $<HTMLInputElement>('input.name');
  const sc = new SurfaceCanvas(canvas);

  const surface = () => draft[side];

  // ---- persistence
  let saveTimer = 0;
  let syncTimer = 0;
  let synced = true;
  const syncToServer = async () => {
    clearTimeout(syncTimer);
    if (!draft.name.trim()) return;
    try {
      await api.putDraft({ ...draft, name: draft.name.trim() });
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
  const statusText = () => {
    const tl = buildTimeline(draft.back.strokes, BACK_REPLAY);
    const parts = [synced ? S.editor.autosavedBoth : S.editor.autosaved];
    if (draft.back.strokes.length) parts.push(S.editor.stats(fmtDuration(tl.duration), fmtDuration(tl.original)));
    return parts.join(' · ');
  };

  // ---- surface clock: each surface has its own continuous timeline
  let clockOffset = 0;
  const resetClock = () => {
    const last = surface().strokes.at(-1)?.points.at(-1)?.[2] ?? 0;
    clockOffset = last + 800 - performance.now();
  };

  // ---- layout
  let cssW = 0;
  const layout = () => {
    const avail = scroller.clientWidth - 24;
    cssW = Math.max(280, Math.min(avail, 900));
    const s = surface();
    sc.resize(cssW, s.h);
    sc.bakeAll(s.strokes);
    sc.frame();
    sheet.style.width = `${cssW}px`;
    const k = cssW / CANVAS_W;
    sheet.style.setProperty('--line', `${GUIDES.line * k}px`);
    sheet.style.setProperty('--mx', `${GUIDES.marginX * k}px`);
    sheet.style.setProperty('--top', `${(GUIDES.top - GUIDES.line) * k}px`);
    sheet.style.setProperty('--page', `${PAGE_H * k}px`);
  };

  const syncUi = () => {
    el.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((b) => b.classList.toggle('on', b.dataset.side === side));
    el.querySelectorAll<HTMLButtonElement>('[data-pen]').forEach((b) => b.classList.toggle('on', b.dataset.pen === pen));
    el.querySelectorAll<HTMLButtonElement>('[data-size]').forEach((b) => b.classList.toggle('on', Number(b.dataset.size) === sizeMul));
    el.querySelectorAll<HTMLButtonElement>('[data-ink]').forEach((b) => b.classList.toggle('on', b.dataset.ink === color));
    sheet.dataset.side = side;
    hintEl.textContent = side === 'front' ? S.editor.frontHint : S.editor.backHint;
    $<HTMLButtonElement>('[data-act="extend"]').hidden = side === 'front';
    $<HTMLButtonElement>('[data-act="shrink"]').hidden = side === 'front';
    $<HTMLButtonElement>('[data-act="extend"]').disabled = surface().h >= MAX_H;
    $<HTMLButtonElement>('[data-act="shrink"]').disabled = !canShrink();
    $<HTMLButtonElement>('[data-act="undo"]').disabled = surface().strokes.length === 0;
    statusEl.textContent = statusText();
  };

  const canShrink = () => {
    const s = surface();
    const newH = s.h - EXTEND_H;
    if (newH < PAGE_H) return false;
    return s.strokes.every((st) => st.points.every((p) => p[1] < newH));
  };

  const setSide = (s: SurfaceKind) => {
    side = s;
    resetClock();
    layout();
    syncUi();
    scroller.scrollTop = 0;
  };

  // ---- drawing (pen + mouse draw, fingers scroll)
  let current: Stroke | null = null;
  let activePointer: number | null = null;
  let rect = canvas.getBoundingClientRect();
  let lastPenAt = 0;
  let rafPending = false;

  const requestDraw = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      sc.frame(current ?? undefined, current?.points.length, false);
    });
  };

  const addPoint = (ev: PointerEvent) => {
    if (!current) return;
    const ts = ev.timeStamp > 1e11 || ev.timeStamp <= 0 ? performance.now() : ev.timeStamp;
    const x = ((ev.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((ev.clientY - rect.top) / rect.height) * surface().h;
    const p = ev.pointerType === 'pen' ? ev.pressure : 0.5;
    const pts = current.points;
    const prev = pts.at(-1);
    const t = Math.max(Math.round(ts + clockOffset), prev?.[2] ?? 0);
    if (prev && Math.hypot(prev[0] - x, prev[1] - y) < 0.4) return;
    const pt: Point = [Math.round(x * 10) / 10, Math.round(y * 10) / 10, t, Math.round(p * 100) / 100];
    pts.push(pt);
  };

  const finishStroke = () => {
    if (!current) return;
    if (current.points.length) {
      surface().strokes.push(current);
      sc.bake(current);
      changed();
    }
    current = null;
    activePointer = null;
    sc.frame();
    syncUi();
  };

  // finger scrolling with a little momentum
  let fingerId: number | null = null;
  let fingerY = 0;
  let fingerT = 0;
  let velocity = 0;
  let momentumRaf = 0;
  const stopMomentum = () => cancelAnimationFrame(momentumRaf);

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      // ignore palms: while/just after the pen is used, or large contacts
      if (activePointer !== null || performance.now() - lastPenAt < 600 || e.width > 45) return;
      if (fingerId !== null) return;
      stopMomentum();
      fingerId = e.pointerId;
      fingerY = e.clientY;
      fingerT = e.timeStamp;
      velocity = 0;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointer !== null) return;
    e.preventDefault();
    stopMomentum();
    fingerId = null;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety; drawing works without it */
    }
    activePointer = e.pointerId;
    rect = canvas.getBoundingClientRect();
    current = { pen, size: Math.round(PENS[pen].size * sizeMul * 10) / 10, color, points: [] };
    addPoint(e);
    requestDraw();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === fingerId) {
      const dy = e.clientY - fingerY;
      const dt = Math.max(1, e.timeStamp - fingerT);
      scroller.scrollTop -= dy;
      velocity = 0.8 * (dy / dt) + 0.2 * velocity;
      fingerY = e.clientY;
      fingerT = e.timeStamp;
      return;
    }
    if (e.pointerId !== activePointer) return;
    lastPenAt = performance.now();
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) addPoint(ev);
    requestDraw();
  });

  const onUp = (e: PointerEvent) => {
    if (e.pointerId === fingerId) {
      fingerId = null;
      let v = velocity;
      let last = performance.now();
      const step = (now: number) => {
        const dt = now - last;
        last = now;
        scroller.scrollTop -= v * dt;
        v *= Math.pow(0.95, dt / 16);
        if (Math.abs(v) > 0.02) momentumRaf = requestAnimationFrame(step);
      };
      if (Math.abs(v) > 0.1) momentumRaf = requestAnimationFrame(step);
      return;
    }
    if (e.pointerId !== activePointer) return;
    lastPenAt = performance.now();
    if (e.type === 'pointerup') addPoint(e);
    finishStroke();
  };
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  // Stop iOS from turning touches into zoom, selection or the magnifier loupe.
  const block = (e: Event) => e.preventDefault();
  canvas.addEventListener('touchstart', block, { passive: false });
  canvas.addEventListener('touchmove', block, { passive: false });
  canvas.addEventListener('contextmenu', block);

  // ---- toolbar
  el.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.side) setSide(btn.dataset.side as SurfaceKind);
    if (btn.dataset.pen) pen = btn.dataset.pen as PenId;
    if (btn.dataset.size) sizeMul = Number(btn.dataset.size);
    if (btn.dataset.ink) color = btn.dataset.ink;
    switch (btn.dataset.act) {
      case 'back':
        await flush();
        showList();
        return;
      case 'undo':
        if (current) break;
        surface().strokes.pop();
        sc.bakeAll(surface().strokes);
        sc.frame();
        changed();
        break;
      case 'clear': {
        const label = side === 'front' ? S.editor.front : S.editor.backSide;
        if (surface().strokes.length && confirm(S.editor.confirmClear(label))) {
          surface().strokes = [];
          resetClock();
          sc.bakeAll([]);
          sc.frame();
          changed();
        }
        break;
      }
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
      case 'preview':
        openPreview(draft, side);
        break;
      case 'save':
        await save(btn);
        break;
    }
    syncUi();
  });

  nameInput.addEventListener('input', () => {
    draft.name = nameInput.value;
    changed();
  });

  const flush = async () => {
    clearTimeout(saveTimer);
    draft.updatedAt = Date.now();
    await drafts.put(draft);
    if (!synced) await syncToServer();
  };

  const save = async (btn: HTMLButtonElement) => {
    const name = nameInput.value.trim();
    if (!name) {
      alert(S.editor.needName);
      nameInput.focus();
      return;
    }
    draft.name = name;
    const input: LetterInput = {
      name, slug: draft.slug, w: CANVAS_W, front: draft.front, back: draft.back,
      photo: null, frontPhoto: null, intro: false,
    };
    btn.disabled = true;
    btn.textContent = S.editor.saving;
    try {
      let id: string;
      try {
        id = draft.savedId ? (await api.update(draft.savedId, input)).id : (await api.create(input)).id;
      } catch (err) {
        // The saved letter was deleted on the server meanwhile: make a new one.
        if (draft.savedId && String(err).startsWith('Error: 404')) id = (await api.create(input)).id;
        else throw err;
      }
      draft.savedId = id;
      draft.dirty = false;
      await flush();
      showSaved(name, letterUrl(id), localLetterUrl(id));
    } catch (err) {
      if (err instanceof AuthError) {
        await flush();
        return showLogin(S.login.wrong);
      }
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

  resetClock();
  layout();
  syncUi();
}

// ---------------------------------------------------------------- preview (phone-sized)

function openPreview(draft: Draft, side: SurfaceKind): void {
  const surface = draft[side];
  const ov = h(`
    <div class="overlay">
      <div class="phone">
        <p class="phone-title">${S.preview.title}</p>
        <div class="phone-screen"><div class="paper"><canvas></canvas></div></div>
        <div class="phone-controls">
          <button data-act="skip">${S.preview.skip}</button>
          <button data-act="replay">${S.preview.replay}</button>
          <button class="primary" data-act="close">${S.preview.close}</button>
        </div>
        <p class="muted stats"></p>
      </div>
    </div>`);
  document.body.append(ov);
  const screen = ov.querySelector('.phone-screen') as HTMLElement;
  const canvas = ov.querySelector('canvas')!;
  const cssW = screen.clientWidth - 24;
  const sc = new SurfaceCanvas(canvas);
  sc.resize(cssW, surface.h);
  const cfg = side === 'back' ? BACK_REPLAY : FRONT_REPLAY;
  const player = new Player(sc, surface.strokes, cfg);
  const k = cssW / CANVAS_W;
  player.onPen = (_x, y) => {
    const target = y * k + 12 - screen.clientHeight * 0.55;
    if (target > screen.scrollTop) screen.scrollTop += (target - screen.scrollTop) * 0.08;
  };
  (ov.querySelector('.stats') as HTMLElement).textContent = S.editor.stats(
    fmtDuration(player.timeline.duration),
    fmtDuration(player.timeline.original),
  );
  const start = () => {
    screen.scrollTop = 0;
    player.play();
  };
  ov.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest('button')?.dataset.act;
    if (act === 'skip') player.skip();
    if (act === 'replay') start();
    if (act === 'close' || e.target === ov) {
      player.stop();
      ov.remove();
    }
  });
  // The recipient sees the front as a finished card, so the preview shows it finished too.
  if (side === 'front') player.skip();
  else start();
}

// ---------------------------------------------------------------- saved dialog

function showSaved(name: string, url: string, testUrl: string): void {
  const ov = h(`
    <div class="overlay">
      <div class="dialog">
        <h2>${esc(S.saved.title(name))}</h2>
        <p class="muted">${S.saved.notYet}</p>
        <input type="text" readonly value="${esc(url)}" />
        <a class="muted" href="${esc(testUrl)}" target="_blank" rel="noopener">${S.saved.testHere}</a>
        <div class="row">
          <button data-act="copy">${S.saved.copy}</button>
          ${'share' in navigator ? `<button data-act="share">${S.saved.share}</button>` : ''}
          <span class="spacer"></span>
          <button class="primary" data-act="done">${S.saved.done}</button>
        </div>
      </div>
    </div>`);
  document.body.append(ov);
  const input = ov.querySelector('input')!;
  input.addEventListener('focus', () => input.select());
  ov.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (btn?.dataset.act === 'copy' && (await copyText(url))) btn.textContent = S.list.copied;
    if (btn?.dataset.act === 'share') navigator.share({ url }).catch(() => {});
    if (btn?.dataset.act === 'done') ov.remove();
  });
}

// ---------------------------------------------------------------- boot

if (auth.get()) showList();
else showLogin();
