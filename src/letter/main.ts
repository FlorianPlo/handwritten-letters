import '../base.css';
import './letter.css';
import { BACK_REPLAY, CANVAS_W, CARD_MAX_W, CARD_MAX_W_LANDSCAPE, PAGE_GUTTER } from '../config';
import { cardWidth, formatOf } from '../format';
import { Player } from '../player';
import { holdFlow, stirFlow } from '../flow';
import { mountBackground, preloadPreset } from '../presets';
import { preloadImages, SurfaceCanvas } from '../render';
import { LinkError, sendReport, type Report } from '../share';
import { isFromService, LetterUnreachable, loadLetter, PinNeeded } from '../store';
import { S } from '../strings';
import { L } from '../strings.link';
import type { Letter } from '../types';

const app = document.getElementById('app')!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function codeFromHash(): string {
  return decodeURIComponent(location.hash.slice(1)).trim().toLowerCase();
}

function askCode(message = ''): void {
  app.innerHTML = `
    <main class="center"><div class="ask">
      ${message ? `<h1>${esc(message)}</h1><p class="muted">${S.letter.notFoundHint}</p>` : ''}
      <form class="row"><input type="text" placeholder="${S.letter.codeLabel}" autocapitalize="off" autocomplete="off" required /><button class="primary">${S.letter.codeSubmit}</button></form>
    </div></main>`;
  app.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    let code = (app.querySelector('input') as HTMLInputElement).value.trim();
    code = code.includes('#') ? code.split('#').pop()! : code;
    if (code) location.hash = encodeURIComponent(code.toLowerCase());
  });
}

/** Not the same as "doesn't exist": the link is probably fine. */
function unreachable(): void {
  app.innerHTML = `
    <main class="center"><div class="ask">
      <h1>${L.letter.unreachable}</h1>
      <p class="muted">${L.letter.unreachableHint}</p>
      <button class="primary">${L.letter.retry}</button>
    </div></main>`;
  app.querySelector('button')!.addEventListener('click', () => void start());
}

/** The sender chose a 6-digit code. */
function askPin(need: PinNeeded): void {
  if (need.why === 'locked') {
    app.innerHTML = `<main class="center"><div class="ask"><h1>${L.letter.pinTitle}</h1><p class="muted pin-text" role="alert">${L.letter.pinLocked}</p></div></main>`;
    return;
  }
  app.innerHTML = `
    <main class="center"><div class="ask">
      <h1>${L.letter.pinTitle}</h1>
      <p class="muted pin-text">${L.letter.pinLead}</p>
      <form class="row"><input class="pin-input" type="text" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="000 000" aria-label="${L.letter.pinLabel}" aria-describedby="pin-status" required /><button class="primary">${L.letter.pinOpen}</button></form>
      <p id="pin-status" class="pin-text" role="alert">${need.why === 'wrong' ? L.letter.pinWrong(need.left) : ''}</p>
    </div></main>`;
  const input = app.querySelector('input')!;
  const button = app.querySelector('button')!;
  input.addEventListener('input', () => {
    // Also takes "482 913", as the sender sees it.
    const digits = input.value.replace(/\D/g, '').slice(0, 6);
    input.value = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
    input.setCustomValidity(digits.length === 6 ? '' : L.letter.pinLabel);
  });
  input.setCustomValidity(L.letter.pinLabel);
  app.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    button.disabled = true;
    button.textContent = L.letter.pinChecking;
    void start(input.value.replace(/\D/g, ''));
  });
  input.focus();
}

/** What was typed to open the letter, for a report that should include everything needed to check it. */
let usedPin = '';

async function start(pin = ''): Promise<void> {
  const code = codeFromHash();
  if (!code) return askCode();
  if (!pin) app.innerHTML = `<main class="center"><p class="muted">${S.letter.loading}</p></main>`;
  usedPin = pin;
  let letter: Letter | null;
  try {
    letter = await loadLetter(code, pin || undefined);
  } catch (err) {
    if (err instanceof PinNeeded) return askPin(err);
    if (err instanceof LetterUnreachable) return unreachable();
    throw err;
  }
  if (!letter) return askCode(S.letter.notFound);
  await Promise.all([
    preloadImages([...letter.front.items, ...letter.back.items]),
    letter.front.background ? undefined : preloadPreset(letter.front.preset, formatOf(letter)),
  ]);
  // The preview inside the editor skips the landing screen.
  if (code.startsWith('draft:')) showCard(letter, false);
  else landing(letter);
}

function landing(l: Letter): void {
  app.innerHTML = `
    <main class="center landing">
      <div>
        <h1>${esc(S.letter.landed(l.name))}</h1>
        <button class="primary open">${S.letter.open}</button>
      </div>
    </main>`;
  app.querySelector('.open')!.addEventListener('click', () => showCard(l, true));
}

// ---------------------------------------------------------------- card

function showCard(l: Letter, animateIn: boolean): void {
  const format = formatOf(l);
  // Not innerWidth: on phones it grows with whatever sticks out, like the wide card just after turning the phone back.
  const pageW = () => document.documentElement.clientWidth;
  const fit = () => cardWidth(format, pageW(), window.innerHeight, PAGE_GUTTER, CARD_MAX_W, CARD_MAX_W_LANDSCAPE);
  let cardW = fit();
  let frontH = (cardW * l.front.h) / CANVAS_W;
  let backH = (cardW * l.back.h) / CANVAS_W;

  /** Swiping this front moves its pictures; only a tap turns the card. */
  const flows = l.front.flair === 'flow' && !!l.front.layers?.length && !reduced;

  app.innerHTML = `
    <main class="stage" data-format="${format}">
      <div class="scene" style="width:${cardW}px">
        <div class="shadow"></div>
        <div class="flipper" style="height:${frontH}px">
          <div class="face front" style="height:${frontH}px">
            <div class="preset-layer"></div>
            <canvas></canvas>
            <div class="shade"></div>
          </div>
          <div class="face back">
            <canvas></canvas>
            <div class="shade"></div>
          </div>
        </div>
      </div>
      <p class="hint">${flows ? S.letter.flowHint : S.letter.flipHint}${format === 'landscape' ? `<span class="sideways">${S.letter.sidewaysHint}</span>` : ''}</p>
      <div class="controls" hidden>
        <button data-act="skip">${S.letter.skip}</button>
        <button data-act="replay" hidden>${S.letter.replay}</button>
        <button class="ghost" data-act="front">${S.letter.turnBack}</button>
      </div>
      ${l.photo ? `<figure class="photo" hidden><img alt="" decoding="async" loading="lazy" src="${l.photo}" /></figure>` : ''}
      ${S.letter.footer ? `<p class="footer" hidden>${esc(S.letter.footer)}</p>` : ''}
      ${isFromService(l) ? `<button class="ghost muted report" hidden>${L.letter.report}</button>` : ''}
    </main>`;

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => app.querySelector(sel) as T;
  const scene = $('.scene');
  const flipper = $('.flipper');
  const shadow = $('.shadow');
  const shades = app.querySelectorAll<HTMLElement>('.shade');
  const hint = $('.hint');
  const controls = $('.controls');
  const skipBtn = $<HTMLButtonElement>('[data-act="skip"]');
  const replayBtn = $<HTMLButtonElement>('[data-act="replay"]');
  const frontBtn = $<HTMLButtonElement>('[data-act="front"]');
  const photo = app.querySelector<HTMLElement>('.photo');
  const footer = app.querySelector<HTMLElement>('.footer');
  const report = app.querySelector<HTMLElement>('.report');
  report?.addEventListener('click', () => openReport(l.id));

  // Front: finished card.
  mountBackground($('.front .preset-layer'), l.front, true, format);
  const front = new SurfaceCanvas(app.querySelector('.front > canvas')!);
  const drawFront = () => {
    front.resize(cardW, l.front.h);
    front.bakeAll(l.front.items);
    front.frame();
  };
  drawFront();

  // Back: written by the player.
  const back = new SurfaceCanvas(app.querySelector('.back > canvas')!);
  back.resize(cardW, l.back.h);
  back.frame();
  const cfg = reduced ? { ...BACK_REPLAY, minMs: 0, maxMs: 4000 } : BACK_REPLAY;
  const player = new Player(back, l.back.items, cfg);
  let started = false;
  let startTimer = 0;

  const showEnd = (on: boolean) => {
    skipBtn.hidden = on;
    replayBtn.hidden = !on;
    if (footer) footer.hidden = !on;
    if (photo) photo.hidden = !on;
    if (report) report.hidden = !on;
    if (on && !reduced) {
      for (const el of [photo, footer]) {
        el?.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: 'ease-out' });
      }
    }
  };
  player.onEnd = () => showEnd(true);
  player.onPen = (y) => {
    const top = back.canvas.getBoundingClientRect().top + scrollY;
    const target = top + (y * cardW) / CANVAS_W - innerHeight * 0.6;
    if (target > scrollY) scrollTo(0, scrollY + (target - scrollY) * 0.08);
  };

  // ---- flip physics: angle 0 = front, ±180 = back
  let angle = 0;
  let raf = 0;
  const render = () => {
    const rad = (angle * Math.PI) / 180;
    const lift = Math.abs(Math.sin(rad));
    // Lifted towards the viewer and tilted a little while turning, like a card picked up by its edge.
    flipper.style.transform = `translateZ(${lift * 60}px) rotateY(${angle}deg) rotateX(${-lift * 6}deg) rotateZ(${-Math.sin(rad) * 1.5}deg)`;
    const sweep = (((angle % 180) + 180) % 180) / 180;
    shades.forEach((s) => {
      s.style.opacity = String(lift * 0.55);
      s.style.backgroundPosition = `${sweep * 100}% 0`;
    });
    shadow.style.transform = `translateY(${lift * 24}px) scaleX(${0.2 + 0.8 * Math.abs(Math.cos(rad))})`;
    shadow.style.opacity = String(0.35 + lift * 0.25);
  };
  const isBack = (a: number) => Math.abs(Math.abs(a) - 180) < 1;

  const settle = (target: number) => {
    const showingBack = isBack(target);
    // After a swipe through the pictures it still has to say how to turn the card.
    if (showingBack || !flows) hint.hidden = true;
    flipper.style.height = `${showingBack ? backH : frontH}px`;
    frontBtn.hidden = !showingBack;
    if (showingBack && !started) {
      started = true;
      controls.hidden = false;
      // Let the card finish growing before the pen starts.
      startTimer = window.setTimeout(() => player.play(), reduced ? 0 : 450);
    }
  };

  const springTo = (target: number, v0 = 0) => {
    cancelAnimationFrame(raf);
    if (reduced) {
      angle = target;
      render();
      return settle(target);
    }
    let v = v0; // deg/s
    // Turning the card over throws its pictures along.
    const throws = flows && Math.abs(target - angle) > 90;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      v += (-170 * (angle - target) - 21 * v) * dt;
      angle += v * dt;
      if (throws) stirFlow(v * dt * 3);
      if (Math.abs(angle - target) < 0.05 && Math.abs(v) < 0.5) {
        angle = target;
        render();
        return settle(target);
      }
      render();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  // Drag follows the finger; release snaps with the throw's momentum. A tap flips.
  let drag: { id: number; x: number; a0: number; lastX: number; lastT: number; v: number; moved: boolean } | null = null;
  scene.addEventListener('pointerdown', (e) => {
    if (drag) return;
    cancelAnimationFrame(raf);
    drag = { id: e.pointerId, x: e.clientX, a0: angle, lastX: e.clientX, lastT: e.timeStamp, v: 0, moved: false };
    holdFlow(true);
    try {
      scene.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  });
  scene.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    if (!drag.moved || reduced) return;
    // The edge under the finger comes towards the viewer, like turning a real card.
    const swiping = flows && !isBack(drag.a0);
    if (swiping) stirFlow(((e.clientX - drag.lastX) / cardW) * CANVAS_W);
    // Pictures that flow take the swipe; the card itself only gives a little.
    angle = drag.a0 + (swiping ? 14 * Math.tanh((dx / cardW) * 1.5) : (dx / cardW) * 200);
    const dt = Math.max(1, e.timeStamp - drag.lastT);
    drag.v = 0.7 * (((e.clientX - drag.lastX) / cardW) * 200 * (1000 / dt)) + 0.3 * drag.v;
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;
    render();
  });
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    holdFlow(false);
    if (!d.moved || reduced) {
      if (e.type === 'pointercancel') return springTo(d.a0);
      return springTo(isBack(d.a0) ? 0 : -180);
    }
    if (flows && !isBack(d.a0)) d.v = 0;
    const projected = angle + d.v * 0.18;
    const target = [-180, 0, 180].reduce((best, t) => (Math.abs(t - projected) < Math.abs(best - projected) ? t : best), 0);
    springTo(target, d.v);
  };
  scene.addEventListener('pointerup', release);
  scene.addEventListener('pointercancel', release);

  controls.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest('button')?.dataset.act;
    // A quick tap can come before the pen has started.
    if (act === 'skip') {
      clearTimeout(startTimer);
      player.skip();
    }
    if (act === 'replay') {
      showEnd(false);
      scene.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      player.play();
    }
    if (act === 'front') {
      scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      springTo(0);
    }
  });

  // The phone was turned, or the window changed: same card, new size. (Height alone changes all the time on phones.)
  let viewW = pageW();
  const onResize = () => {
    if (!scene.isConnected) return window.removeEventListener('resize', onResize);
    if (pageW() === viewW) return;
    viewW = pageW();
    cardW = fit();
    frontH = (cardW * l.front.h) / CANVAS_W;
    backH = (cardW * l.back.h) / CANVAS_W;
    scene.style.width = `${cardW}px`;
    $('.face.front').style.height = `${frontH}px`;
    flipper.style.height = `${isBack(angle) ? backH : frontH}px`;
    drawFront();
    back.resize(cardW, l.back.h);
    player.refresh();
  };
  window.addEventListener('resize', onResize);

  render();
  if (animateIn && !reduced) {
    scene.animate(
      [
        { opacity: 0, transform: 'translateY(40px) scale(0.92) rotate(-2deg)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
}

// ---------------------------------------------------------------- report (letters from the link service only)

function openReport(code: string): void {
  const dlg = document.createElement('dialog');
  dlg.className = 'report-dialog';
  dlg.setAttribute('aria-labelledby', 'report-title');
  dlg.innerHTML = `
    <form>
      <h2 id="report-title">${L.report.title}</h2>
      <fieldset>
        <legend>${L.report.reason}</legend>
        ${Object.entries(L.report.reasons).map(([k, v]) => `<label><input type="radio" name="reason" value="${k}" required /> ${v}</label>`).join('')}
      </fieldset>
      <label class="message">${L.report.message}<textarea name="message" rows="3" maxlength="2000"></textarea></label>
      <label><input type="checkbox" name="link" /> <span>${L.report.withLink}<br /><span class="muted">${L.report.withLinkHint}</span></span></label>
      <p class="status" role="alert"></p>
      <div class="row"><button class="primary">${L.report.send}</button><button type="button" data-act="close">${L.report.cancel}</button></div>
    </form>`;
  const form = dlg.querySelector('form')!;
  const status = dlg.querySelector('.status')!;
  const send = dlg.querySelector<HTMLButtonElement>('.primary')!;
  dlg.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-act="close"]')) dlg.close();
  });
  dlg.addEventListener('close', () => dlg.remove());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const report: Report = { reason: data.get('reason') as Report['reason'] };
    const message = String(data.get('message') ?? '').trim();
    if (message) report.message = message;
    if (data.get('link')) report.link = usedPin ? `${location.href} (code ${usedPin})` : location.href;
    send.disabled = true;
    send.textContent = L.report.sending;
    status.textContent = '';
    try {
      await sendReport(code, report);
      dlg.innerHTML = `<h2 id="report-title">${L.report.title}</h2><p role="status">${L.report.done}</p><div class="row"><button class="primary" data-act="close">${L.report.close}</button></div>`;
      dlg.querySelector('button')!.focus();
    } catch (err) {
      send.disabled = false;
      send.textContent = L.report.send;
      const kind = err instanceof LinkError ? err.kind : 'service';
      status.textContent = kind === 'limit' ? L.report.limit : kind === 'gone' ? L.problem.gone : L.report.failed;
    }
  });
  document.body.append(dlg);
  dlg.showModal();
}

window.addEventListener('hashchange', () => void start());
void start();
