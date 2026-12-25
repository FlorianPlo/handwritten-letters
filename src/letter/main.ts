import { LinkError, sendReport, type Report } from '../share';
import { isFromService, LetterUnreachable, loadLetter, PinNeeded } from '../store';
import { S } from '../strings';
import { L } from '../strings.link';
import type { Letter } from '../types';
import { esc, landing, preload, showCard } from './view';

const app = document.getElementById('app')!;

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
  await preload(letter);
  // The preview inside the editor skips the landing screen.
  if (code.startsWith('draft:')) showCard(letter, false);
  else landing(letter, isFromService(letter) ? () => openReport(letter.id) : undefined);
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
