/** All visible text in one place. Translate here. */
export const S = {
  pens: { fountain: 'Fountain pen', fineliner: 'Fineliner', brush: 'Brush' },
  fonts: { hand: 'Handwriting', serif: 'Serif', sans: 'Sans', typewriter: 'Typewriter' },
  inks: {
    navy: 'Navy', black: 'Black', blue: 'Blue', red: 'Red', green: 'Green',
    gold: 'Gold', lightGold: 'Light gold', snow: 'Snow white', custom: 'Custom colour',
  } as Record<string, string>,
  presets: {
    photo: 'Your photo', plain: 'Plain', night: 'Winter night', pines: 'Snowy pines', baubles: 'Baubles',
    hearts: 'Bleeding hearts', rose: 'Wild rose', butterflies: 'Butterflies', bouquet: 'Bouquet', slice: 'Slice of cake',
    peonies: 'Peonies', plum: 'Plum blossom', puppies: 'Puppies', wisteria: 'Wisteria', wave: 'Wave and moon',
    road: 'Long road', sparrow: 'Sparrow in snow',
    redGold: 'Red & gold', balloons: 'Balloons', confetti: 'Confetti', cake: 'Cake', postcard: 'Postcard',
  } as Record<string, string>,
  presetGroups: {
    love: 'Love and thanks', birthday: 'Birthday', wedding: 'Wedding and baby', thinking: 'Thinking of you', winter: 'Winter', simple: 'Simple',
  } as Record<string, string>,

  home: {
    title: 'Handwritten letters',
  },

  list: {
    title: 'Letters',
    modeServer: 'Saving to the letters/ folder on the computer running the dev server.',
    modeBrowser: 'Your letters stay in this browser. Nothing is uploaded.',
    modeLinks: 'Your letters stay in this browser. Creating a link uploads a locked copy that opens only with that link, and with a code if you want.',
    namePlaceholder: 'Who is it for? (optional)',
    add: 'New letter',
    unnamed: 'New letter',
    empty: 'empty',
    draft: (n: number) => (n ? `Draft · ${n} ${n === 1 ? 'item' : 'items'}` : 'Draft'),
    saved: 'Saved',
    changed: 'Changed, not saved yet',
    linkUntil: (date: string) => `Link works until ${date}`,
    linkPin: (pin: string) => `Code ${pin}`,
    linkOver: 'The link has expired',
    changedSinceSent: 'Changed since you sent it',
    createLink: 'Create link',
    copy: 'Copy link',
    copied: 'Copied ✓',
    open: 'Open',
    download: 'Download',
    fileOnly: 'Only in this browser',
    remove: 'Delete',
    /** `online` also names what happens to the link; `null` = the letter has none. */
    confirmRemove: (name: string, online: 'copy' | 'link' | null) =>
      `Delete the WHOLE letter${name ? ` to ${name}` : ''}, front and back?${
        online === 'copy' ? ' The online copy goes too, so its link stops working.' : online === 'link' ? ' Its link stops working.' : ''
      }

To only redo the writing, open the letter and use Clear instead.`,
    removeOnlineFailed: 'The online copy could not be deleted, so the letter is still here too. Check your internet connection and try again.',
    confirmRemoveHere: 'This browser is not allowed to delete the online copy, because the link was made in another one. Delete the letter here anyway? The link keeps working.',
    backup: 'Download backup',
    importBackup: 'Import backup',
    imported: (drafts: number, letters: number) =>
      `Imported ${drafts} ${drafts === 1 ? 'draft' : 'drafts'}${letters ? ` and ${letters} saved ${letters === 1 ? 'letter' : 'letters'}` : ''}.`,
    importFailed: 'This file is not a backup from here.',
  },

  editor: {
    front: 'Front',
    backSide: 'Back',
    sideLabel: 'Side of the card',
    toolLabel: 'Tool',
    sizeLabel: 'Size',
    colourLabel: 'Colour',
    typeLabels: { pen: 'Pen type', text: 'Font', erase: 'What to erase' },
    more: 'More',
    formatLabel: 'Shape of the card',
    formats: { portrait: 'Portrait', landscape: 'Landscape' },
    confirmFormat: {
      portrait: 'Change the card to portrait? Everything on the front moves together to fit the new page. Nothing is lost.',
      landscape: 'Change the card to landscape? Everything on the front moves together, and gets smaller if it needs to. Nothing is lost.',
    },
    tools: { pen: 'Pen', text: 'Text', erase: 'Eraser', move: 'Move' },
    eraseModes: { detail: 'Rub out', object: 'Whole item' },
    eraseHint: 'Rub out removes parts. Whole item removes every stroke, text or photo you touch.',
    moveHint: 'Drag to move. Corners resize. On a touch screen you can also pinch.',
    textDone: 'Done',
    undo: 'Undo',
    redo: 'Redo',
    clear: 'Clear',
    extend: '+ Space',
    shrink: '− Space',
    image: 'Image',
    endPhoto: 'End photo',
    endPhotoSet: 'End photo ✓',
    removeEndPhoto: 'Remove the end photo?',
    design: 'Card design',
    chooseCard: 'Choose a card',
    fingerDraws: 'Finger draws',
    deleteItem: 'Delete',
    editText: 'Edit text',
    toBack: 'Behind',
    asBackground: 'Use as whole front',
    bgPhoto: 'Your photo',
    textPlaceholder: 'Type here …',
    preview: 'Preview',
    save: 'Save',
    send: 'Send',
    saving: 'Saving …',
    nameLabel: 'For',
    namePlaceholder: 'Who is it for?',
    savedLocal: 'Saved in this browser',
    savedBoth: 'Saved in this browser and on the computer',
    frontHint: 'Front: their name, a drawing, a photo …',
    backHint: 'Back: the letter. It writes itself when they turn the card over.',
    textHint: 'Tap where the text should start.',
    stats: (play: string, written: string) => `Replay ${play} · written in ${written}`,
    needName: 'Please enter a name first.',
    saveFailed: 'Saving failed: ',
  },

  preview: { close: 'Close', turn: 'Turn phone' },

  saved: {
    title: (name: string) => `The letter to ${name} is saved`,
    copy: 'Copy',
    share: 'Share',
    open: 'Open',
    done: 'Done',
    serverNote: 'The link works once the site is built and online (npm run build, then upload dist/).',
    ownSite: 'Do you run your own copy of this site?',
    browserNote: 'Download the encrypted letter and put it into the letters/ folder of your site. Then this link opens it.',
    download: 'Encrypted letter',
    noCrypto: 'Downloading the encrypted letter needs https or localhost.',
  },

  /** A letter saved as one HTML file: the dialog, and what the file itself says. */
  letterFile: {
    ways: 'How do you want to send it?',
    wayLink: 'Private link',
    wayFile: 'Only as a file',
    what: 'Download the whole letter as one file and send it yourself, for example by email. Nothing is uploaded.',
    lock: 'Lock it with a password',
    lockHint: 'Without one, anyone who has the file can open it.',
    password: 'Password',
    passwordHint: 'Send it another way than the file. A forgotten password can’t be recovered, but you can download the letter again here.',
    copy: 'Copy',
    download: 'Download letter',
    preparing: 'Preparing …',
    failed: 'The file couldn’t be made. Please check your connection and try again.',
    opens: 'It opens in a browser, best on a computer. iPhones often only show a preview: there an unlocked letter appears as a picture that doesn’t move, and a locked one can’t be opened.',
    also: 'Download as a file',
    back: 'Back',

    title: 'A letter for you',
    locked: 'This letter is locked.',
    lead: 'Type the password you got from the person who wrote it.',
    wrong: 'That’s not the right password.',
    cannotUnlock: 'This app can’t unlock it. Please open the file in a browser on a computer.',
    stillHint: 'Open this file in a browser on a computer to watch the letter write itself.',
    stillLocked: 'This letter is locked. Please open the file in a browser on a computer.',
  },

  letter: {
    loading: 'One moment …',
    notFound: 'This letter doesn’t exist.',
    notFoundHint: 'Maybe the link got cut off, or the letter was deleted. You can paste the code from the link here:',
    codeLabel: 'Code',
    codeSubmit: 'Open',
    landed: (name: string) => `Something landed for you, ${name}.`,
    open: 'Open',
    flipHint: 'Tap or swipe to turn over',
    sidewaysHint: 'Turn your phone sideways to see it bigger',
    flowHint: 'Swipe through the pictures, tap to turn over',
    skip: 'Skip',
    replay: 'Replay',
    turnBack: 'Front',
    report: 'Report this letter',
    /** Optional line under every letter. Keep personal settings out of here: this file is public. */
    footer: '',
  },
};

export function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}
