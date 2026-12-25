import { cryptoAvailable } from '../crypto';
import { copyText, download, letterFile, letterUrl, type LetterStore } from '../store';
import { S } from '../strings';
import { esc, h } from './dom';

/** Shown after saving: the link, and ways to pass it on. */
export function showSaved(store: LetterStore, name: string, id: string): void {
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
