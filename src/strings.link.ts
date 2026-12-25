/** Text for private links: the dialog after saving, the delete link, and reporting a letter. */
const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export const L = {
  date: (iso: string) => fmt.format(new Date(iso)),

  create: {
    lead: 'Create a private link to send it.',
    how: 'The letter is encrypted here, in your browser. Only the encrypted file is uploaded, and the server can’t read it.',
    who: 'Anyone who has the link can open the letter. It is deleted after 1 year, or whenever you delete it.',
    privacy: 'Privacy',
    button: 'Create link',
    working: 'Encrypting and uploading …',
    later: 'Not now',
    retry: 'Try again',
  },

  ready: {
    title: (name: string) => `The link to ${name}’s letter`,
    label: 'Private link',
    until: (date: string) => `Works until ${date}.`,
    changed: 'You changed the letter since. The link still shows the older version.',
    update: 'Update link',
    updated: 'Updated. The link is the same.',
    copyDelete: 'Copy delete link',
    copyDeleteHint: 'If this browser ever forgets the letter, you can still delete it online with the delete link. Keep it to yourself.',
    remove: 'Delete online copy',
    removeAsk: 'Delete the online copy? The link stops working at once. The letter itself stays here.',
    removeYes: 'Delete',
    removeNo: 'Keep it',
    removing: 'Deleting …',
    removed: 'The online copy is deleted. The link no longer works.',
  },

  needHttps: 'Creating a link needs https. Open this page with https:// to send the letter.',

  problem: {
    size: 'The letter is too large to send (over 8 MB). Photos are the reason: remove one, or add a smaller version of it.',
    limitSoon: 'That was a lot of uploads in a short time. Please try again in a minute.',
    limitDay: 'Today’s limit for uploads is reached. Your letter is saved here, please try again tomorrow.',
    offline: 'You seem to be offline. Your letter is saved here, please try again when you’re connected.',
    service: 'The link service can’t be reached right now. Your letter is saved here, please try again later.',
    denied: 'This browser isn’t allowed to change the online copy. It was made in another browser, or with an older backup.',
    blocked: 'This letter was reported and removed. It can’t be put online again.',
    gone: 'There is no online copy any more.',
  },

  deleteLink: {
    title: 'Delete this letter?',
    text: 'This deletes the online copy. The link you sent stops working at once, and this can’t be undone.',
    yes: 'Delete',
    no: 'Cancel',
    working: 'Deleting …',
    done: 'The letter is deleted. Its link no longer works.',
    gone: 'This letter is already gone. Its link doesn’t work any more.',
    denied: 'This delete link doesn’t fit the letter. Maybe it got cut off?',
    broken: 'This delete link is incomplete. Please copy the whole link again.',
    offline: 'You seem to be offline. Nothing was deleted yet. Try again?',
    failed: 'The link service can’t be reached right now. Nothing was deleted yet. Try again later.',
    close: 'Close',
  },

  letter: {
    unreachable: 'Can’t reach the letter right now.',
    unreachableHint: 'Check your connection and try again.',
    retry: 'Try again',
    report: 'Report this letter',
  },

  report: {
    title: 'Report this letter',
    reason: 'What is wrong with it?',
    reasons: {
      illegal: 'Something illegal',
      harassment: 'Threats or harassment',
      privacy: 'Private things about someone',
      spam: 'Spam or fraud',
      other: 'Something else',
    },
    message: 'Anything else? (optional)',
    withLink: 'Include the full link, so that the letter can be checked',
    withLinkHint: 'Letters are encrypted. Without the link nobody else can see what it says.',
    send: 'Send report',
    sending: 'Sending …',
    cancel: 'Cancel',
    done: 'Thank you. The report has been sent.',
    close: 'Close',
    limit: 'You have sent several reports today. Please try again tomorrow.',
    failed: 'The report couldn’t be sent. Please try again.',
  },
};
