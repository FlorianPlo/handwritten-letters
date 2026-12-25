import './saved.css';
import { newPin, showPin } from '../codes';
import { cryptoAvailable } from '../crypto';
import { deleteLink, isLive, LinkError, linksNeedHttps, linksOn, publish, shareFor, unpublish } from '../share';
import { copyText, download, letterFile, letterUrl, rootUrl, type LetterStore } from '../store';
import { S } from '../strings';
import { L } from '../strings.link';
import { esc, h } from './dom';
import { fileChoice, filePane, setFileChoice } from './file-pane';

/** Shown after saving: the link, and ways to pass it on. */
export function showSaved(store: LetterStore, name: string, id: string): void {
  if (linksOn()) showLink(store, name, id);
  else showLocal(store, name, id);
}

/**
 * Opens a dialog and removes it once it's closed. The browser's own <dialog> keeps the focus inside,
 * closes on Escape and gives the focus back afterwards.
 */
export function openDialog(): HTMLDialogElement {
  const dlg = h('<dialog class="dialog saved" aria-labelledby="dlg-title"></dialog>') as HTMLDialogElement;
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  return dlg;
}

const shareButton = () => ('share' in navigator ? `<button data-act="share">${S.saved.share}</button>` : '');
const linkField = (url: string) => `<input type="text" readonly value="${esc(url)}" aria-label="${L.ready.label}" />`;

/** What every version of the dialog can do. */
async function commonAct(dlg: HTMLDialogElement, btn: HTMLButtonElement, url: string): Promise<void> {
  const act = btn.dataset.act;
  if (act === 'done') dlg.close();
  if (act === 'copy' && (await copyText(url, dlg))) btn.textContent = S.list.copied;
  if (act === 'share') navigator.share({ url }).catch(() => {});
}

// ---------------------------------------------------------------- without a link service

function showLocal(store: LetterStore, name: string, id: string): void {
  const url = letterUrl(id);
  const browser = store.mode === 'browser';
  const note = browser ? S.saved.browserNote : S.saved.serverNote;
  const dlg = openDialog();
  dlg.innerHTML = `
    <h2 id="dlg-title">${esc(S.saved.title(name))}</h2>
    <div class="slot"></div>
    ${linksNeedHttps() ? `<p class="muted">${L.needHttps}</p>` : ''}
    <details class="manage">
      <summary>${S.saved.ownSite}</summary>
      <p class="muted">${note}</p>
      ${linkField(url)}
      <div class="row">
        <button data-act="copy">${S.saved.copy}</button>
        <a class="button" href="${esc(url)}" target="_blank" rel="noopener">${S.saved.open}</a>
        ${browser && cryptoAvailable() ? `<button data-act="file">${S.saved.download}</button>` : ''}
      </div>
      ${browser && !cryptoAvailable() ? `<p class="muted">${S.saved.noCrypto}</p>` : ''}
    </details>
    <div class="row"><span class="spacer"></span><button data-act="done">${S.saved.done}</button></div>`;
  dlg.querySelector('.slot')!.replaceWith(filePane(store, id, dlg));
  dlg.querySelector('input')!.addEventListener('focus', (e) => (e.target as HTMLInputElement).select());
  dlg.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.act === 'file') {
      const f = await letterFile(await store.get(id));
      download(f.name, f.content);
    } else await commonAct(dlg, btn, url);
  });
  dlg.showModal();
}

// ---------------------------------------------------------------- with a link service

function problemText(err: unknown): string {
  if (!(err instanceof LinkError)) return L.problem.service;
  if (err.kind === 'limit') return err.retryAfter > 120 ? L.problem.limitDay : L.problem.limitSoon;
  return L.problem[err.kind];
}

function showLink(store: LetterStore, name: string, id: string): void {
  const url = letterUrl(id);
  const dlg = openDialog();
  let busy = false;
  /** The choice survives a failed try. */
  let wantsPin = true;

  /** Fills the dialog; `status` is the outcome of the last step, and read out. */
  const show = (html: string, status = '', bad = false) => {
    dlg.innerHTML = html;
    // Right below the title, where it is seen on a small screen too.
    dlg.querySelector('h2')!.after(h(`<p class="outcome${bad ? ' bad' : ''}" role="${bad ? 'alert' : 'status'}"></p>`));
    dlg.querySelector('.outcome')!.textContent = status;
    dlg.querySelector('input')?.addEventListener('focus', (e) => (e.target as HTMLInputElement).select());
    dlg.querySelector<HTMLElement>('[autofocus]')?.focus();
  };

  /** Link or file. Choosing the file is remembered, so nobody uploads that letter by accident. */
  const ways = (file: boolean) => `
    <div class="ways" role="group" aria-label="${S.letterFile.ways}">
      <button data-act="way-link" aria-pressed="${!file}">${S.letterFile.wayLink}</button>
      <button data-act="way-file" aria-pressed="${file}">${S.letterFile.wayFile}</button>
    </div>`;

  /** `live`: there is an online copy as well, so this only makes a file and changes nothing else. */
  const asFile = (live = false, status = '') => {
    show(
      `<h2 id="dlg-title">${esc(S.saved.title(name))}</h2>
      ${live ? '' : ways(true)}
      <div class="slot"></div>
      <div class="row">${live ? `<button data-act="keep">${S.letterFile.back}</button>` : ''}<span class="spacer"></span><button data-act="done">${S.saved.done}</button></div>`,
      status,
    );
    dlg.querySelector('.slot')!.replaceWith(filePane(store, id, dlg));
  };

  const offer = (status = '', bad = false) => {
    if (fileChoice(id).only) return asFile(false, status);
    show(
      `<h2 id="dlg-title">${esc(S.saved.title(name))}</h2>
      ${ways(false)}
      <p>${L.create.lead}</p>
      <label class="pin-choice"><input type="checkbox" name="pin" ${wantsPin ? 'checked' : ''} /> <span>${L.create.pin}<br /><span class="muted">${L.create.pinHint}</span></span></label>
      <p class="muted">${L.create.how} ${L.create.who} <a href="${rootUrl('privacy/')}" target="_blank" rel="noopener">${L.create.privacy}</a></p>
      <div class="row">
        <button class="primary" data-act="publish" autofocus>${bad ? L.create.retry : L.create.button}</button>
        <span class="spacer"></span>
        <button data-act="done">${L.create.later}</button>
      </div>`,
      status,
      bad,
    );
  };

  const online = async (status = '', bad = false) => {
    const share = shareFor(id);
    if (!isLive(share)) return offer(status, bad);
    const [updatedAt, forDeleting] = await Promise.all([
      store.get(id).then((l) => l.updatedAt).catch(() => share.version),
      deleteLink(share),
    ]);
    const changed = updatedAt !== share.version;
    show(
      `<h2 id="dlg-title">${esc(L.ready.title(name))}</h2>
      ${changed ? `<div class="changed"><p>${L.ready.changed}</p><button class="primary" data-act="publish" autofocus>${bad ? L.create.retry : L.ready.update}</button></div>` : ''}
      ${linkField(url)}
      <div class="row">
        <button ${changed ? '' : 'class="primary" autofocus'} data-act="copy">${S.saved.copy}</button>
        ${shareButton()}
        <a class="button" href="${esc(url)}" target="_blank" rel="noopener">${S.saved.open}</a>
        <span class="spacer"></span>
        <button data-act="done">${S.saved.done}</button>
      </div>
      ${share.pin ? `<div class="pin"><p>${L.ready.pin} <strong>${showPin(share.pin)}</strong></p><button data-act="copy-pin" data-pin="${share.pin}">${L.ready.copyPin}</button><p class="muted">${L.ready.pinHint}</p></div>` : ''}
      <p>${L.ready.until(L.date(share.expiresAt))}</p>
      <div class="manage">
        <div class="row">
          <button class="ghost" data-act="new-pin">${share.pin ? L.ready.newPin : L.ready.addPin}</button>
          ${share.pin ? `<button class="ghost" data-act="drop-pin">${L.ready.dropPin}</button>` : ''}
          <button class="ghost" data-act="as-file">${S.letterFile.also}</button>
        </div>
        <p class="muted">${L.ready.copyDeleteHint}</p>
        <div class="row">
          <button class="ghost" data-act="copy-delete" data-link="${esc(forDeleting)}">${L.ready.copyDelete}</button>
          <button class="ghost" data-act="ask-remove">${L.ready.remove}</button>
        </div>
      </div>`,
      status,
      bad,
    );
  };

  const askRemove = () =>
    show(
      `<h2 id="dlg-title">${esc(L.ready.title(name))}</h2>
      <p>${L.ready.removeAsk}</p>
      <div class="row">
        <button class="primary" data-act="remove">${L.ready.removeYes}</button>
        <button data-act="keep" autofocus>${L.ready.removeNo}</button>
      </div>`,
    );

  /** Buttons wait while something is on its way. Closing the dialog is fine, it goes on in the background. */
  const wait = (text: string) => {
    dlg.querySelectorAll<HTMLButtonElement>('button:not([data-act="done"])').forEach((b) => (b.disabled = true));
    const p = dlg.querySelector<HTMLElement>('.outcome')!;
    p.className = 'outcome';
    p.textContent = text;
  };

  dlg.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'copy-delete' && (await copyText(btn.dataset.link!, dlg))) btn.textContent = S.list.copied;
    if (act === 'copy-pin' && (await copyText(btn.dataset.pin!, dlg))) btn.textContent = S.list.copied;
    if (act === 'way-link' || act === 'way-file') {
      if (busy) return;
      setFileChoice(id, { only: act === 'way-file' });
      offer();
      dlg.querySelector<HTMLElement>(`[data-act=${act}]`)?.focus();
    }
    if (act === 'as-file') asFile(true);
    if (act === 'ask-remove') askRemove();
    if (act === 'keep') void online();
    if ((act === 'publish' || act === 'remove' || act === 'new-pin' || act === 'drop-pin') && !busy) {
      busy = true;
      const update = isLive(shareFor(id));
      wantsPin = dlg.querySelector<HTMLInputElement>('[name=pin]')?.checked ?? wantsPin;
      wait(act === 'remove' ? L.ready.removing : L.create.working);
      try {
        if (act === 'remove') await unpublish(id);
        // An update keeps the digits it has.
        else await publish(await store.get(id), act === 'new-pin' ? newPin() : act === 'drop-pin' ? null : update ? undefined : wantsPin ? newPin() : null);
        const done = { remove: L.ready.removed, 'new-pin': L.ready.pinAdded, 'drop-pin': L.ready.pinDropped, publish: update ? L.ready.updated : '' };
        await online(done[act]);
      } catch (err) {
        await online(problemText(err), true);
      }
      busy = false;
    } else await commonAct(dlg, btn, url);
  });

  if (isLive(shareFor(id))) void online().then(() => dlg.showModal());
  else {
    offer();
    dlg.showModal();
  }
}
