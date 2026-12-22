import { SITE } from './site.config';

/** All visible text in one place. Translate here. */
export const S = {
  pens: { fountain: 'Fountain pen', fineliner: 'Fineliner', brush: 'Brush' },
  fonts: { hand: 'Handwriting', serif: 'Serif', sans: 'Sans', typewriter: 'Typewriter' },
  inks: {
    navy: 'Navy', black: 'Black', blue: 'Blue', red: 'Red', green: 'Green',
    gold: 'Gold', lightGold: 'Light gold', snow: 'Snow white', custom: 'Custom colour',
  } as Record<string, string>,
  presets: {
    plain: 'Plain', night: 'Winter night', pines: 'Snowy pines', baubles: 'Baubles',
    postcard: 'Postcard', redGold: 'Red & gold',
  } as Record<string, string>,

  home: {
    title: 'Handwritten letters',
    lead: 'Write a letter by hand. Your friend opens a private link, turns the card over, and watches it write itself, stroke by stroke.',
    write: 'Write a letter',
    example: 'See an example',
  },

  list: {
    title: 'Letters',
    modeServer: 'Saving to the letters/ folder on the computer running the dev server.',
    modeBrowser: 'Saving in this browser only. Nothing is uploaded.',
    newName: 'Another name',
    add: 'Add',
    empty: 'empty',
    draft: (n: number) => `Draft · ${n} ${n === 1 ? 'item' : 'items'}`,
    saved: 'Saved',
    changed: 'Changed, not saved yet',
    copy: 'Copy link',
    copied: 'Copied ✓',
    open: 'Open',
    download: 'Letter file',
    remove: 'Delete',
    confirmRemove: (name: string) => `Delete the letter to ${name}? Its link stops working.`,
    backup: 'Download backup',
    importBackup: 'Import backup',
    imported: (n: number) => `Imported ${n} drafts.`,
  },

  editor: {
    back: '← Letters',
    front: 'Front',
    backSide: 'Back',
    tools: { pen: 'Pen', text: 'Text', move: 'Move' },
    undo: 'Undo',
    clear: 'Clear',
    confirmClear: (side: string) => `Clear the whole ${side.toLowerCase()} side?`,
    extend: '+ Space',
    shrink: '− Space',
    image: 'Image',
    endPhoto: 'End photo',
    endPhotoSet: 'End photo ✓',
    removeEndPhoto: 'Remove the end photo?',
    design: 'Card design',
    fingerDraws: 'Finger draws',
    deleteItem: 'Delete',
    preview: 'Preview',
    save: 'Save',
    saving: 'Saving …',
    namePlaceholder: 'Name',
    savedLocal: 'Saved in this browser',
    savedBoth: 'Saved in this browser and on the computer',
    frontHint: 'Front: their name, a drawing, a photo …',
    backHint: 'Back: the letter. It writes itself when they turn the card over.',
    textHint: 'Tap where the text should start.',
    stats: (play: string, written: string) => `Replay ${play} · written in ${written}`,
    needName: 'Please enter a name first.',
    saveFailed: 'Saving failed: ',
  },

  preview: { close: 'Close' },

  saved: {
    title: (name: string) => `The letter to ${name} is saved`,
    copy: 'Copy',
    share: 'Share',
    open: 'Open',
    done: 'Done',
    serverNote: 'The link works once the site is built and online (npm run build, then upload dist/).',
    browserNote:
      'The letter is only in this browser. To send it, download the letter file and put it into the letters/ folder of your hosted site.',
    download: 'Download letter file',
    noCrypto: 'Downloading the letter file needs https or localhost.',
  },

  letter: {
    loading: 'One moment …',
    notFound: 'This letter doesn’t exist.',
    notFoundHint: 'Maybe the link got cut off? Paste the code from it here:',
    codeLabel: 'Code',
    codeSubmit: 'Open',
    landed: (name: string) => `Something landed for you, ${name}.`,
    open: 'Open',
    flipHint: 'Tap or swipe to turn over',
    skip: 'Skip',
    replay: 'Replay',
    turnBack: 'Front',
    footer: SITE.signature,
  },
};

export function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}
