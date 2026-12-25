import './saved.css';
import { cryptoAvailable } from '../crypto';
import { deleteLink, isLive, LinkError, linksNeedHttps, linksOn, publish, shareFor, unpublish } from '../share';
import { copyText, download, letterFile, letterUrl, rootUrl, type LetterStore } from '../store';
import { S } from '../strings';
import { L } from '../strings.link';
import { esc, h } from './dom';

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
  const note = linksNeedHttps() ? L.needHttps : browser ? S.saved.browserNote : S.saved.serverNote;
  const dlg = openDialog();
  dlg.innerHTML = `
    <h2 id="dlg-title">${esc(S.saved.title(name))}</h2>
    ${linkField(url)}
    <div class="row">
      <button data-act="copy">${S.saved.copy}</button>
      ${shareButton()}
      <a class="button" href="${esc(url)}" target="_blank" rel="noopener">${S.saved.open}</a>
      <span class="spacer"></span>
      <button class="primary" data-act="done" autofocus>${S.saved.done}</button>
    </div>
    <p class="muted">${note}</p>
    ${browser && cryptoAvailable() ? `<button data-act="file">${S.saved.download}</button>` : ''}
    ${browser && !cryptoAvailable() && !linksNeedHttps() ? `<p class="muted">${S.saved.noCrypto}</p>` : ''}`;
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

  /** Fills the dialog; `status` is the outcome of the last step, and read out. */
  const show = (html: string, status = '', bad = false) => {
    dlg.innerHTML = html;
    // Right below the title, where it is seen on a small screen too.
    dlg.querySelector('h2')!.after(h(`<p class="outcome${bad ? ' bad' : ''}" role="${bad ? 'alert' : 'status'}"></p>`));
    dlg.querySelector('.outcome')!.textContent = status;
    dlg.querySelector('input')?.addEventListener('focus', (e) => (e.target as HTMLInputElement).select());
    dlg.querySelector<HTMLElement>('[autofocus]')?.focus();
  };

  const offer = (status = '', bad = false) =>
    show(
      `<h2 id="dlg-title">${esc(S.saved.title(name))}</h2>
      <p>${L.create.lead}</p>
      <p class="muted">${L.create.how} ${L.create.who} <a href="${rootUrl('privacy/')}" target="_blank" rel="noopener">${L.create.privacy}</a></p>
      <div class="row">
        <button class="primary" data-act="publish" autofocus>${bad ? L.create.retry : L.create.button}</button>
        <span class="spacer"></span>
        <button data-act="done">${L.create.later}</button>
      </div>`,
      status,
      bad,
    );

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
      <p>${L.ready.until(L.date(share.expiresAt))}</p>
      <div class="manage">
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
    if (act === 'ask-remove') askRemove();
    if (act === 'keep') void online();
    if ((act === 'publish' || act === 'remove') && !busy) {
      busy = true;
      const update = isLive(shareFor(id));
      wait(act === 'publish' ? L.create.working : L.ready.removing);
      try {
        if (act === 'publish') await publish(await store.get(id));
        else await unpublish(id);
        await online(act === 'remove' ? L.ready.removed : update ? L.ready.updated : '');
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
