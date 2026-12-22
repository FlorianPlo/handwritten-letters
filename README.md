# Handwritten letters

Write a letter by hand – on an iPad with an Apple Pencil, with a finger, a mouse, or by typing –
and send each person a private link. They open it, turn the card over, and watch the letter write
itself, stroke by stroke, in your real order and rhythm.

- **Write page** (`write/`): pen, text and images; three pen types, colour picker, ready-made
  card designs for the front, an end photo, phone-sized preview, autosave.
- **Letter page** (`letter/#<code>`): landing screen → front of the card → turn it over with a
  tap or a swipe → the back writes itself → photo and signature.
- **Replay timing**: real timing inside each stroke, long pauses cut short, the whole letter
  scaled to a target length (`BACK_REPLAY` in `src/config.ts`). Recordings are stored raw,
  so you can change timing and design later without rewriting anything.
- **Static and private**: it's a plain static site, no server or database. Each letter is published
  as a file encrypted with its own random code. The code is in the link, never sent to the server
  (it's after the `#`), and without it the file can't be found or read.

All text is in `src/strings.ts`, if you want another language.

## Try it

```bash
npm install
npm run dev
```

Open `http://localhost:5173/`. The example letter is at `letter/#demo`.

### Writing on an iPad

Run `npm run dev` on your computer, put the iPad on the same Wi-Fi, and open
`http://<your-computer's-ip>:5173/write/` in Safari (type the `http://`).
On macOS you may need to allow the app running the dev server under
System Settings → Privacy & Security → Local Network.

The Pencil draws and fingers scroll. Without a Pencil, turn on **Finger draws** (then two fingers scroll).

## Where letters are saved

| Running as | Letters are saved … |
|---|---|
| `npm run dev` | as JSON files in `letters/` on that computer (drafts in `letters/drafts/`). Gitignored. |
| any hosted copy (e.g. the GitHub Pages demo) | only in that browser. **Letter file** downloads the encrypted file for publishing. |

The write page also has **Download backup** / **Import backup** for everything in the browser.

## Publishing your letters

The site is static, so it runs on any host. A letter link looks like
`https://your-site/letter/#anna-k3m9x2p7q4w8z5n6` and only works once the letter's encrypted file is on the site.

**If you wrote with `npm run dev`:**

```bash
npm run build
```

`dist/` now contains the site plus one encrypted file per letter in `dist/letters/`.
Upload the whole `dist/` folder to your host, for example:

- **Netlify**: drag `dist/` onto app.netlify.com/drop
- **Vercel**: `npx vercel deploy dist --prod`
- **Cloudflare Pages**: `npx wrangler pages deploy dist`
- **Your own web space**: copy `dist/` via FTP/SFTP/rsync; it works in any sub-folder

**If you wrote in the browser on a hosted copy:** download each **Letter file** and put it into
`public/letters/` (create the folder), then rebuild and redeploy. These files are encrypted, so they
can live in a public repository as long as the links stay private.

### GitHub Pages

The repository includes `.github/workflows/pages.yml`. In your fork, set
**Settings → Pages → Source: GitHub Actions** and push to `main`. The site appears at
`https://<user>.github.io/<repo>/` with the example letter and a write page anyone can try in their own browser.
Letters in `letters/` are gitignored and never published that way; use `public/letters/` as described above.

## Personal settings

Copy `src/site.local.example.ts` to `src/site.local.ts` and set the names that appear on the write page
and the signature under every letter. The file is gitignored.

## Configuration

- `src/config.ts` – card size, guide lines, colours, fonts, replay speed
- `src/presets.ts` – front card designs (SVG, with optional animation)
- `src/pens.ts` – pen types (built on [perfect-freehand](https://github.com/steveruizok/perfect-freehand))
- `src/strings.ts` – all text

## Project layout

```
index.html, src/home.ts          start page
write/, src/write/               write page
letter/, src/letter/             letter page (card, flip, replay)
src/timeline.ts, src/player.ts   replay timing and progressive drawing
src/render.ts                    drawing strokes, text and images on canvas
src/crypto.ts                    file names and encryption (AES-GCM, PBKDF2)
src/store.ts                     saving: browser (IndexedDB) or dev server files
plugin/letters.ts                dev-server file API + encrypting letters at build time
examples/demo.json               the example letter (npm run demo regenerates it)
```

## Privacy notes

- Codes have ~79 random bits, so a file can't be guessed or brute-forced.
- Letters never appear in the HTML or JavaScript; pages send `noindex`.
- If the names in `site.local.ts` are set, they're part of the write page's JavaScript in your own build.
  Leave the list empty if you publish the write page and don't want them visible.
