import { SITE } from './site.config';

/** All visible text in one place. */
export const S = {
  pens: { fueller: 'Füller', fineliner: 'Fineliner', pinsel: 'Pinsel' },
  inks: { blau: 'Dunkelblau', schwarz: 'Schwarz', rot: 'Rot', gruen: 'Grün', gold: 'Gold' } as Record<string, string>,

  login: {
    title: 'Danke 2026 – Schreibtisch',
    password: 'Passwort',
    submit: 'Anmelden',
    wrong: 'Falsches Passwort.',
  },

  list: {
    title: 'Briefe 2026',
    newName: 'Weiterer Name',
    add: 'Hinzufügen',
    empty: 'noch leer',
    draft: (n: number) => `Entwurf · ${n} Striche`,
    saved: 'Gespeichert',
    changed: 'Geändert, nicht gespeichert',
    copy: 'Link kopieren',
    copied: 'Kopiert ✓',
    remove: 'Löschen',
    confirmRemove: (name: string) =>
      `Brief an ${name} löschen? Der Link funktioniert danach nicht mehr, der lokale Entwurf auch weg.`,
    logout: 'Abmelden',
    offline: 'Server nicht erreichbar – Entwürfe sind trotzdem lokal da.',
  },

  editor: {
    back: '← Übersicht',
    front: 'Vorderseite',
    backSide: 'Rückseite',
    undo: 'Rückgängig',
    clear: 'Leeren',
    confirmClear: (side: string) => `${side} wirklich komplett leeren?`,
    extend: '+ Platz',
    shrink: '− Platz',
    preview: 'Vorschau',
    save: 'Speichern',
    saving: 'Speichert …',
    namePlaceholder: 'Name auf dem Link',
    autosaved: 'Auf dem iPad gesichert',
    autosavedBoth: 'Auf iPad und Mac gesichert',
    frontHint: 'Vorderseite: Name, Zeichnung, Gruß',
    backHint: 'Rückseite: der Brief – schreibt sich beim Empfänger von selbst',
    stats: (play: string, written: string) => `Abspielzeit ${play} · geschrieben in ${written}`,
    needName: 'Bitte zuerst einen Namen eintragen.',
    saveFailed: 'Speichern fehlgeschlagen: ',
  },

  preview: {
    title: 'So sieht es am Handy aus',
    skip: 'Überspringen',
    replay: 'Nochmal',
    close: 'Schließen',
  },

  saved: {
    title: (name: string) => `Brief an ${name} ist gespeichert`,
    notYet: 'Der Link bleibt immer gleich. Er funktioniert für andere erst, wenn veröffentlicht ist.',
    testHere: 'Hier im WLAN ansehen →',
    copy: 'Kopieren',
    share: 'Teilen',
    done: 'Fertig',
  },

  letter: {
    loading: 'Einen Moment …',
    notFound: 'Diesen Brief gibt es nicht.',
    notFoundHint: 'Vielleicht ist der Link nicht ganz vollständig?',
    tooMany: 'Zu viele Versuche. Bitte später nochmal probieren.',
    codeLabel: 'Code',
    codeSubmit: 'Öffnen',
    landed: (name: string) => `Da ist etwas für dich gelandet, ${name}.`,
    open: 'Öffnen',
    flipHint: 'Tippen oder wischen zum Umdrehen',
    skip: 'Überspringen',
    replay: 'Nochmal',
    footer: SITE.signature,
  },
};

export function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}
