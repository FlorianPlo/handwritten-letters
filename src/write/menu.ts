/**
 * Small menus that drop down from the toolbar. In the markup, a button with `data-menu="x"` opens the
 * element with `data-panel="x"`; both live inside the bar.
 *
 * While a menu is open, an invisible shield lies over everything below the bar. The tap that closes the
 * menu lands on the shield and never on the card, so it can't draw, erase, select or finish a text.
 */
export interface Menus {
  close(): void;
  destroy(): void;
}

const GAP = 6;

export function setupMenus(root: HTMLElement, bar: HTMLElement, on: { open(id: string): void; close(): void }): Menus {
  let panel: HTMLElement | null = null;
  let anchor: HTMLElement | null = null;
  let viaTab = false;

  const shield = document.createElement('div');
  shield.className = 'menu-shield';
  shield.hidden = true;
  root.append(shield);

  /** Keeps the panel on the screen, above an open keyboard and clear of the notch (the bar's padding knows about it). */
  const place = () => {
    if (!panel || !anchor) return;
    const pad = getComputedStyle(bar.firstElementChild!);
    const left = Math.max(8, parseFloat(pad.paddingLeft));
    const right = innerWidth - Math.max(8, parseFloat(pad.paddingRight));
    const vv = window.visualViewport;
    const bottom = vv ? Math.min(innerHeight, vv.offsetTop + vv.height) : innerHeight;
    const a = anchor.getBoundingClientRect();
    // Big panels hang below the whole bar; small ones right below their button.
    const top = (panel.classList.contains('designs') ? bar : anchor).getBoundingClientRect().bottom + GAP;
    panel.style.setProperty('--panel-w', `${right - left}px`);
    panel.style.setProperty('--panel-h', `${Math.max(120, bottom - top - 10)}px`);
    const w = panel.offsetWidth;
    panel.style.setProperty('--panel-x', `${Math.round(Math.max(left, Math.min(a.left, right - w)))}px`);
    panel.style.setProperty('--panel-y', `${Math.round(top)}px`);
  };

  const close = (refocus = true) => {
    if (!panel || !anchor) return;
    const p = panel;
    const a = anchor;
    panel = anchor = null;
    const hadFocus = p.contains(document.activeElement);
    p.removeAttribute('data-open');
    bar.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    shield.hidden = true;
    if (hadFocus && refocus) a.focus({ preventScroll: true });
    on.close();
  };

  const choices = () =>
    panel ? [...panel.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter((b) => b.offsetParent !== null || b.getClientRects().length > 0) : [];

  const open = (opener: HTMLElement, focusInside: boolean) => {
    const id = opener.dataset.menu!;
    // Opened from inside another menu ("More"): drop down from that menu's button instead.
    const from = opener.closest('[data-panel]') && anchor ? anchor : opener;
    close(false);
    const p = bar.querySelector<HTMLElement>(`[data-panel="${id}"]`);
    if (!p) return;
    on.open(id);
    panel = p;
    anchor = from;
    p.setAttribute('data-open', '');
    opener.setAttribute('aria-expanded', 'true');
    from.setAttribute('aria-expanded', 'true');
    shield.hidden = false;
    place();
    const now = p.querySelector<HTMLElement>('.on');
    now?.scrollIntoView({ block: 'nearest' });
    if (focusInside) (choices().find((b) => b === now) ?? choices()[0])?.focus({ preventScroll: true });
  };

  // ---- the shield
  shield.addEventListener('pointerdown', (e) => {
    // A palm resting on the screen must not close the menu under the Pencil.
    if (e.pointerType === 'touch' && e.width > 45) return;
    e.preventDefault();
    if (!panel) return;
    close();
    // Stay until this tap is over, so none of its events reach the card. But never in the way of the next one.
    shield.hidden = false;
    const gone = () => {
      clearTimeout(timer);
      if (!panel) shield.hidden = true;
    };
    const timer = window.setTimeout(gone, 350);
    for (const t of ['pointerup', 'pointercancel']) shield.addEventListener(t, () => setTimeout(gone), { once: true });
  });
  // No scrolling, no emulated mouse events, and the focus stays in a text being typed.
  for (const t of ['touchstart', 'touchmove', 'mousedown', 'contextmenu'])
    shield.addEventListener(t, (e) => e.preventDefault(), { passive: false });

  // ---- the bar
  const onBarClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const opener = t.closest<HTMLElement>('[data-menu]');
    const byKey = e.detail === 0;
    if (opener) {
      if (opener === anchor) close();
      else open(opener, byKey);
      return;
    }
    if (!panel) return;
    if (panel.contains(t)) {
      if (t.closest('button') && !t.closest('[data-keep]')) close();
    } else close(false);
  };
  bar.addEventListener('click', onBarClick);

  // ---- keyboard. Capturing, so Escape closes the menu and does nothing else.
  const onKey = (e: KeyboardEvent) => {
    viaTab = e.key === 'Tab';
    const at = document.activeElement as HTMLElement | null;
    if (!panel) {
      if (e.key === 'ArrowDown' && at?.matches('[data-menu]') && bar.contains(at)) {
        e.preventDefault();
        e.stopPropagation();
        open(at, true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const a = anchor;
      const typing = at?.tagName === 'TEXTAREA';
      close();
      if (!typing) a?.focus({ preventScroll: true });
      return;
    }
    // Safari doesn't focus a clicked button, so "nothing focused" counts as being in the menu.
    if (at && at !== document.body && !bar.contains(at)) return;
    const list = choices();
    const i = at ? list.indexOf(at) : -1;
    const to: Record<string, number> = {
      ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i < 0 ? list.length - 1 : i - 1, ArrowLeft: i < 0 ? list.length - 1 : i - 1, Home: 0, End: list.length - 1,
    };
    if (!(e.key in to) || !list.length) return;
    e.preventDefault();
    e.stopPropagation();
    list[(to[e.key] + list.length) % list.length].focus();
  };
  document.addEventListener('keydown', onKey, true);
  /** Tabbing out of a menu closes it. */
  const onFocus = (e: FocusEvent) => {
    const t = e.target as HTMLElement;
    if (panel && viaTab && t !== anchor && !panel.contains(t)) close(false);
  };
  document.addEventListener('focusin', onFocus);
  const onResize = () => {
    if (anchor && !anchor.getClientRects().length) close(false);
    else place();
  };
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);

  return {
    close: () => close(false),
    destroy() {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    },
  };
}
