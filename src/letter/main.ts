import '../base.css';
import './letter.css';
import { BACK_REPLAY, CANVAS_W } from '../config';
import { Player } from '../player';
import { SurfaceCanvas } from '../render';
import { S } from '../strings';
import type { Letter } from '../types';

// Milestone-1 version: landing → front → tap → replay. Plane, 3D flip, photo come next.

const app = document.getElementById('app')!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function codeFromPath(): string {
  const m = location.pathname.match(/^\/l\/([^/]+)/);
  return m ? decodeURIComponent(m[1]).toLowerCase() : '';
}

function askCode(msg = ''): void {
  app.innerHTML = `
    <div class="center"><div>
      ${msg ? `<h1>${esc(msg)}</h1>` : ''}
      <form><input type="text" placeholder="${S.letter.codeLabel}" autocapitalize="off" required /><button class="primary">${S.letter.codeSubmit}</button></form>
    </div></div>`;
  app.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = (app.querySelector('input') as HTMLInputElement).value.trim().toLowerCase();
    if (code) location.href = `/l/${encodeURIComponent(code)}`;
  });
}

async function load(code: string): Promise<void> {
  app.innerHTML = `<div class="center"><p class="muted">${S.letter.loading}</p></div>`;
  const res = await fetch(`/danke/api/letter/${encodeURIComponent(code)}`);
  if (res.status === 429) return askCode(S.letter.tooMany);
  if (!res.ok) return askCode(S.letter.notFound);
  const letter = (await res.json()) as Letter;
  landing(letter);
}

function landing(l: Letter): void {
  app.innerHTML = `
    <div class="center"><div>
      <h1>${esc(S.letter.landed(l.name))}</h1>
      <button class="primary">${S.letter.open}</button>
    </div></div>`;
  app.querySelector('button')!.addEventListener('click', () => front(l));
}

function cardWidth(): number {
  return Math.min(window.innerWidth - 24, 540);
}

function front(l: Letter): void {
  app.innerHTML = `
    <div class="stage">
      <div class="card"><canvas></canvas></div>
      <p class="hint">${S.letter.flipHint}</p>
    </div>`;
  const sc = new SurfaceCanvas(app.querySelector('canvas')!);
  sc.resize(cardWidth(), l.front.h);
  sc.bakeAll(l.front.strokes);
  sc.frame();
  app.querySelector('.card')!.addEventListener('click', () => back(l));
}

function back(l: Letter): void {
  app.innerHTML = `
    <div class="stage">
      <div class="card"><canvas></canvas></div>
      <div class="controls">
        <button data-act="skip">${S.letter.skip}</button>
        <button data-act="replay" hidden>${S.letter.replay}</button>
      </div>
      <p class="footer">${S.letter.footer}</p>
    </div>`;
  const w = cardWidth();
  const sc = new SurfaceCanvas(app.querySelector('canvas')!);
  sc.resize(w, l.back.h);
  const cfg = reduced ? { ...BACK_REPLAY, minMs: 0, maxMs: 4000 } : BACK_REPLAY;
  const player = new Player(sc, l.back.strokes, cfg);
  const canvasTop = (app.querySelector('canvas') as HTMLElement).getBoundingClientRect().top + scrollY;
  player.onPen = (_x, y) => {
    const target = canvasTop + (y * w) / CANVAS_W - innerHeight * 0.55;
    if (target > scrollY) scrollTo(0, scrollY + (target - scrollY) * 0.08);
  };
  const skipBtn = app.querySelector('[data-act="skip"]') as HTMLButtonElement;
  const replayBtn = app.querySelector('[data-act="replay"]') as HTMLButtonElement;
  player.onEnd = () => {
    skipBtn.hidden = true;
    replayBtn.hidden = false;
  };
  skipBtn.onclick = () => player.skip();
  replayBtn.onclick = () => {
    skipBtn.hidden = false;
    replayBtn.hidden = true;
    scrollTo(0, 0);
    player.play();
  };
  player.play();
}

const code = codeFromPath();
if (code) load(code);
else askCode();
