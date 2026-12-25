/** Text of the start page and the privacy page. */

/**
 * Who runs this copy of the site. Austrian and EU law want this on the privacy page.
 * All empty: the page has no imprint and names GitHub as the contact. Some empty: a yellow blank shows what is missing. Running your own copy? Then this has to be you.
 */
export const OWNER = {
  name: '',
  address: '',
  email: '',
  /** Date of the privacy text, e.g. '1 January 2027'. */
  date: '',
};

export const CODE_URL = 'https://github.com/FlorianPlo/handwritten-letters';

export const H = {
  title: 'Handwritten letters',
  write: 'Write a letter',
  example: 'Open the example',
  replay: 'Replay',
  /** For screen readers; the letter itself is drawn on a canvas. */
  sheet: 'An example letter that writes itself',

  /** `links`: this copy can put letters online. Otherwise nothing here may promise a link. */
  lead: (links: boolean) =>
    links
      ? 'Write a letter by hand and send it as a private link. Your friend turns the card over and watches it write itself, stroke by stroke.'
      : 'Write a letter by hand. Your friend turns the card over and watches it write itself, stroke by stroke.',

  about: (links: boolean): { title: string; text: string }[] => [
    {
      title: 'How it works',
      text:
        'Write with a pen on a tablet, with a finger, a mouse or the keyboard. Pick a card for the front and add photos if you like. ' +
        (links
          ? 'Then create a link and send it, or download the letter as one file. Whoever opens it sees your letter written again in the same order, in about half a minute.'
          : 'Then download the letter as one file and send it yourself. Whoever opens it in a browser sees your letter written again in the same order, in about half a minute.'),
    },
    {
      title: 'Who can read it',
      text: links
        ? 'Everyone who has the link, and nobody else. The letter is encrypted in your browser before it’s uploaded, and the key is only in the link, so the server can’t read it. An online letter is deleted after a year, or earlier if you delete it.'
        : 'Only you, until you pass it on. Your letters stay in this browser and nothing is uploaded. When you download a letter to send it, you can lock it with a password.',
    },
    {
      title: 'What it costs',
      text: 'Nothing. There is no account, no advertising and no tracking. The code is open, so you can look at how it works or run your own copy.',
    },
  ],

  footer: { home: 'Start page', privacy: 'Privacy', imprint: 'Imprint', code: 'Code on GitHub', cards: 'Card pictures' },

  privacy: {
    title: 'Privacy',
    lead: (links: boolean) =>
      links
        ? 'Your letters are encrypted in your browser before they go anywhere, and I can’t read them. There are no cookies, no tracking and no statistics about visitors.'
        : 'Your letters stay in your browser, and I can’t read them. There are no cookies, no tracking and no statistics about visitors.',
    /** After "write to", as long as there is no e-mail address. */
    contact: 'me on GitHub',
    changed: (date: string) => `Last changed: ${date}`,

    /** Plain HTML. `links` as above: what this copy doesn’t do isn’t described either. */
    sections: (links: boolean, email: string): { title: string; html: string }[] => [
      {
        title: 'While you write',
        html: `
          <p>Letters, drafts and photos are kept in your browser, on your device. Besides them the browser only remembers what the site needs to work: the pen and text settings you used last${links ? ', and for letters you put online, what it needs to change or delete them' : ''}.</p>
          <p>You can delete letters on the write page, or everything at once by clearing the data of this site in your browser. Browsers sometimes clear such data by themselves, so download a backup of what matters to you.</p>
          ${links ? '' : '<p>This copy of the site can’t put letters online. Nothing you write is uploaded.</p>'}`,
      },
      ...(links
        ? [
            {
              title: 'When you create a link',
              html: `
                <p>Your browser encrypts the letter and uploads the encrypted file to a storage run by Cloudflare. The key is in the link, after the #. Browsers don’t send that part to a server, so neither Cloudflare nor I can open the letter.</p>
                <p><strong>Whoever has the link can read the letter</strong>, unless you protect it with a 6-digit code: then they need both, and after 10 wrong codes the letter stays shut until you upload it again. The code itself isn’t sent to a server either. The link also starts with the name you gave the letter.</p>
                <p>Stored next to the encrypted file are its size, when it was uploaded, when it will be deleted, and a fingerprint of the key your browser needs to delete it. With a 6-digit code also a fingerprint to check it, and the number of wrong tries. There’s no name and no address of yours.</p>
                <p>The file is deleted one year after you last uploaded it. You can delete it earlier: on the write page, in the browser you created the link with, or anywhere with the delete link you can copy there.</p>`,
            },
          ]
        : []),
      {
        title: 'Your IP address',
        html: `
          <p>Every server you load a page from sees your IP address. The pages of this site are hosted by GitHub (GitHub Pages)${links ? ', letters sent as a link by Cloudflare' : ''}. ${links ? 'Both are companies in the USA and may keep technical logs for a while' : 'GitHub is a company in the USA and may keep technical logs for a while'}: see the privacy information of <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub</a>${links ? ' and <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a>' : ''}.</p>
          ${links ? '<p>To prevent abuse, the service counts how often someone uploads or reports a letter in a day. For that it stores a scrambled form of the IP address (a salted hash) and deletes it when the day is over. Technical backups at Cloudflare can hold it for up to 30 more days. I don’t see or keep IP addresses.</p>' : ''}`,
      },
      ...(links
        ? [
            {
              title: 'Reporting a letter',
              html: `
                <p>If you received a letter that is illegal, harasses you or gives away something private, you can report it on the page of the letter, or write to ${email}.</p>
                <p>A report contains the reason, your message, the time and the file name of the letter. The link is only included if you choose so; without it I can’t open the letter. Reports are deleted after 90 days. If I remove a letter, its file name stays on a list so that it can’t be uploaded again.</p>`,
            },
          ]
        : []),
      {
        title: 'Your rights',
        html: `
          <p>You can ask what is stored about you, have it corrected, handed over or deleted, and object to its use or have it restricted. Write to ${email}.</p>
          ${links ? '<p>There are no accounts and the letters are encrypted, so nobody can search them for a person, not even I. To find a letter I need its link or its file name. With the link (and the code, if it has one) I could also read it, so only send that if you’re fine with it.</p>' : ''}
          <p>You can also complain to the <a href="https://www.dsb.gv.at/">Austrian data protection authority</a> (Österreichische Datenschutzbehörde).</p>
          <p>${links ? 'The legal basis for storing a letter is that you asked for it (Art. 6(1)(b) GDPR). For the technical logs, the counting and the reports it' : 'The legal basis for the technical logs'} is the legitimate interest in keeping the site safe and working (Art. 6(1)(f) GDPR).</p>`,
      },
    ],
    imprint: 'Imprint',
    imprintLead: 'Responsible for this site and for the data described above:',
    imprintNote: (links: boolean) =>
      `This is a private site without commercial purpose, about a free tool for writing letters by hand.${links ? ' The letters are written by the people who use it. They are encrypted, so I don’t know what is in them.' : ''}`,
    blanks: { name: 'NAME', address: 'ADDRESS', email: 'E-MAIL', date: 'DATE' },
  },
};
