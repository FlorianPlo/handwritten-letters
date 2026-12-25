/** Line icons for the toolbar: 24 px grid, same stroke everywhere, colour from the text. */
const svg = (body: string) =>
  `<svg class="icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  back: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  caret: '<svg class="caret" viewBox="0 0 10 6" width="9" height="6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m1.2 1.2 3.8 3.6 3.8-3.6"/></svg>',
  pen: svg('<path d="M4 20l1.2-4.6L16.4 4.2a1.8 1.8 0 0 1 2.6 0l.8.8a1.8 1.8 0 0 1 0 2.6L8.6 18.8 4 20Z"/><path d="m14.2 6.4 3.4 3.4"/>'),
  text: svg('<path d="M5.5 7.5V5.2h13v2.3M12 5.2v13.6M9.3 18.8h5.4"/>'),
  erase: svg('<path d="m13.4 4.6 6 6a1.6 1.6 0 0 1 0 2.3L13 19.2H8.8l-4.2-4.1a1.6 1.6 0 0 1 0-2.3l6.5-8.2a1.6 1.6 0 0 1 2.3 0Z"/><path d="m8 8.8 7.2 7.2M12.6 19.2h7.2"/>'),
  move: svg('<path d="M12 3.8v16.4M3.8 12h16.4M9.6 6.2 12 3.8l2.4 2.4M9.6 17.8l2.4 2.4 2.4-2.4M6.2 9.6 3.8 12l2.4 2.4M17.8 9.6l2.4 2.4-2.4 2.4"/>'),
  undo: svg('<path d="M8.4 5 4.2 9.2l4.2 4.2"/><path d="M4.6 9.2h9.6a5.1 5.1 0 0 1 0 10.2H9.4"/>'),
  redo: svg('<path d="m15.6 5 4.2 4.2-4.2 4.2"/><path d="M19.4 9.2H9.8a5.1 5.1 0 0 0 0 10.2h4.8"/>'),
  preview: svg('<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.7"/>'),
  more: svg('<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="2.8"/>'),
  check: svg('<path d="m5 12.6 4.6 4.6L19 7.4"/>'),
  portrait: svg('<rect x="6.8" y="3.8" width="10.4" height="16.4" rx="1.6"/>'),
  landscape: svg('<rect x="3.8" y="6.8" width="16.4" height="10.4" rx="1.6"/>'),
  detail: svg('<path d="M3 13.5c1.6-3.4 3.3-4 5.2-1.6M15.8 12.1c1.9 2.4 3.6 1.8 5.2-1.6"/><path d="m10.4 9.6 3.2 4.8M13.6 9.6l-3.2 4.8" stroke-width="1.3"/>'),
  object: svg('<rect x="4.5" y="4.5" width="15" height="15" rx="2" stroke-dasharray="3 3"/><path d="m9.4 9.4 5.2 5.2M14.6 9.4l-5.2 5.2"/>'),
  turn: svg('<path d="M5 13.5A7.2 7.2 0 1 1 7.6 18"/><path d="M4.6 18.6 7.6 18l.5-3"/>'),
};
