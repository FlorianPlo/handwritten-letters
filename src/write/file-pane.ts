import { cleanPassword, newPassword } from '../codes';
import { cryptoAvailable } from '../crypto';
import { copyText, type LetterStore } from '../store';
import { S } from '../strings';
import { h } from './dom';
import { letterHtml } from './letter-file';

/** What this browser remembers about a letter sent as a file. */
interface FileChoice {
  /** The sender wants no link for it: only the file. */
  only?: boolean;
  /** Stays the same for every download, so that a file sent earlier can still be opened. */
  password?: string;
  locked?: boolean;
}
const KEY = 'hl-files';

function all(): Record<string, FileChoice> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
export const fileChoice = (id: string): FileChoice => all()[id] ?? {};
export function setFileChoice(id: string, change: FileChoice | null): void {
  const map = all();
  if (change) map[id] = { ...map[id], ...change };
  else delete map[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* private mode or full */
  }
}

/** The part of the dialog that saves the letter as one HTML file. */
export function filePane(store: LetterStore, id: string, dlg: HTMLDialogElement): HTMLElement {
  const T = S.letterFile;
  const canLock = cryptoAvailable();
  const el = h(`
    <div class="file-pane">
      <p>${T.what}</p>
      ${canLock ? `<label class="pin-choice"><input type="checkbox" name="lock" /> <span>${T.lock}<br /><span class="muted">${T.lockHint}</span></span></label>` : ''}
      <div class="pin" hidden><p>${T.password} <strong class="long"></strong></p><button data-do="copy">${T.copy}</button><p class="muted">${T.passwordHint}</p></div>
      <div class="row"><button class="primary" data-do="download">${T.download}</button><button data-do="share" hidden>${S.saved.share}</button></div>
      <p class="outcome bad" role="alert"></p>
      <p class="muted">${T.opens}</p>
    </div>`);
  const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
  const lock = el.querySelector<HTMLInputElement>('[name=lock]');
  const buttons = [$<HTMLButtonElement>('[data-do=download]'), $<HTMLButtonElement>('[data-do=share]')];
  let file: File | null = null;
  let round = 0;

  /** Made before anyone taps: browsers only allow sharing right after the tap. */
  const prepare = async () => {
    const mine = ++round;
    file = null;
    for (const b of buttons) b.disabled = true;
    buttons[0].textContent = T.preparing;
    $('.outcome').textContent = '';
    const choice = fileChoice(id);
    const password = lock?.checked ? (choice.password ?? newPassword()) : undefined;
    if (password) setFileChoice(id, { password });
    $('.pin').hidden = !password;
    $('.pin strong').textContent = password ?? '';
    try {
      const made = await letterHtml(await store.get(id), password && cleanPassword(password));
      if (mine !== round) return;
      file = made;
      for (const b of buttons) b.disabled = false;
      buttons[1].hidden = !navigator.canShare?.({ files: [made] });
    } catch {
      if (mine === round) $('.outcome').textContent = T.failed;
    }
    if (mine === round) buttons[0].textContent = T.download;
  };

  if (lock) {
    lock.checked = !!fileChoice(id).locked;
    lock.addEventListener('change', () => {
      setFileChoice(id, { locked: lock.checked });
      void prepare();
    });
  }
  el.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
    if (btn?.dataset.do === 'copy' && (await copyText($('.pin strong').textContent!, dlg))) btn.textContent = S.list.copied;
    if (!file) return;
    if (btn?.dataset.do === 'share') navigator.share({ files: [file] }).catch(() => {});
    if (btn?.dataset.do === 'download') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      dlg.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }
  });
  void prepare();
  return el;
}
