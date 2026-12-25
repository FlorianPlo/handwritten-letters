import { deleteOnline, LinkError } from '../share';
import { linkApi } from '../store';
import { L } from '../strings.link';
import { openDialog } from './saved';

/**
 * Handles <site>/write/#delete=<hash>.<token>: asks, deletes the online copy, tells the result.
 * Call it before the write page starts. Resolves when the dialog is closed: true if the page was
 * opened with such a link (it's taken out of the address), false if there was nothing to do.
 */
export async function handleDeleteLink(): Promise<boolean> {
  if (!location.hash.startsWith('#delete=')) return false;
  const m = location.hash.match(/^#delete=([0-9a-f]{64})\.([A-Za-z0-9_-]{22,128})$/);
  // Nobody should find the token in the address or the history.
  history.replaceState(null, '', location.pathname + location.search);

  const dlg = openDialog();
  const closed = new Promise<boolean>((resolve) => dlg.addEventListener('close', () => resolve(true)));
  const show = (text: string, buttons: string) => {
    dlg.innerHTML = `<h2 id="dlg-title">${L.deleteLink.title}</h2><p role="status">${text}</p><div class="row">${buttons}</div>`;
    dlg.querySelector<HTMLElement>('[autofocus]')?.focus();
  };
  const ask = (text: string) =>
    show(text, `<button class="primary" data-act="yes">${L.deleteLink.yes}</button><button data-act="no" autofocus>${L.deleteLink.no}</button>`);
  const tell = (text: string) => show(text, `<button class="primary" data-act="no" autofocus>${L.deleteLink.close}</button>`);

  dlg.addEventListener('click', async (e) => {
    const act = (e.target as HTMLElement).closest('button')?.dataset.act;
    if (act === 'no') dlg.close();
    if (act !== 'yes' || !m) return;
    show(L.deleteLink.working, '');
    try {
      await deleteOnline(m[1], m[2]);
      tell(L.deleteLink.done);
    } catch (err) {
      const kind = err instanceof LinkError ? err.kind : 'service';
      if (kind === 'gone') tell(L.deleteLink.gone);
      else if (kind === 'denied') tell(L.deleteLink.denied);
      else ask(kind === 'offline' ? L.deleteLink.offline : L.deleteLink.failed);
    }
  });

  if (!m) tell(L.deleteLink.broken);
  else if (!linkApi()) tell(L.deleteLink.failed);
  else ask(L.deleteLink.text);
  dlg.showModal();
  return closed;
}
