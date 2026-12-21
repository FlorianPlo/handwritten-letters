# Handwritten letters

Write personal letters by hand on an iPad with an Apple Pencil, and send each person a private link.
When they open it, they see a card with their name; when they turn it over, your handwriting
writes itself stroke by stroke, with your real stroke order, rhythm and pen pressure.

- **Capture page** (`/danke/write/`): pen-only drawing (fingers scroll), front and back side,
  three pen types, colours, undo, phone-sized preview, autosave.
- **Recipient page** (`/l/<code>`): landing → front → flip → handwriting replay.
- **Replay timing**: real timing inside each stroke, long pauses cut short, the whole letter
  scaled to a target length. Recordings are stored raw, so timing and design can change
  any time without re-writing anything.
- **Privacy**: every letter has its own random code (`anna-7k2f9x`). There is no public list
  of letters, and letters are never part of the page or its JavaScript. Pages send `noindex`.

The interface is in German; every visible string is in `src/strings.ts`.

## Quick start

Needs Node 20+.

```bash
npm install
cp src/site.local.example.ts src/site.local.ts   # your names, domain and signature
echo "ADMIN_PASSWORD=choose-something" > .dev.vars
npm run dev
```

Open `http://localhost:5173/danke/write/` and log in with that password.

**Writing on the iPad:** put the computer and the iPad on the same Wi-Fi and open
`http://<your-computer's-ip>:5173/danke/write/` in Safari. On macOS, allow the app that runs
the dev server under System Settings → Privacy & Security → Local Network. Type `http://`
explicitly so Safari doesn't try https.

## Where things are stored

| What | Where |
|---|---|
| Draft while writing | in the iPad's browser (IndexedDB), and copied to the dev server a few seconds later |
| Saved letters | in the server's key-value store. Locally that's `.cloudflare/state/`; when deployed, Cloudflare KV |
| Backups | `npm run backup` (dev server running) writes every letter and draft as JSON to `backups/<time>/` |

`backups/`, `.cloudflare/`, `.dev.vars`, `.env` and `src/site.local.ts` are gitignored, so nothing
personal ends up in the repository.

## Configuration

- `src/site.local.ts` – recipients, public domain, signature (see `site.local.example.ts`)
- `src/config.ts` – card size, guide lines, ink colours, replay speed (`BACK_REPLAY`)
- `src/strings.ts` – all text
- `src/pens.ts` – pen types (built on [perfect-freehand](https://github.com/steveruizok/perfect-freehand))

## Hosting

The recipients open their link from anywhere, so the recipient page and the letters need to be
online. Writing can stay on your own computer.

### Cloudflare Workers (recommended, free plan is enough)

The project is a Cloudflare Worker with static assets and one KV namespace.

```bash
npx wrangler login
npx wrangler kv namespace create LETTERS        # copy the id
echo "LETTERS_KV_ID=<that id>" > .env
npx wrangler secret put ADMIN_PASSWORD
npm run deploy
```

It then runs on `thanks-2026.<you>.workers.dev`. To use your own domain, add it as a custom
domain in the Cloudflare dashboard. If the domain already serves another site, route only
`/l/*` and `/danke/*` to this worker (or forward them from your existing worker).

### GitHub Pages and other static hosts

Not supported yet: saving and loading letters needs a small server. A static mode (letters
exported as files encrypted with their code, so they can be hosted anywhere) is planned.

## Project layout

```
danke/write/index.html, src/write/   capture page
danke/letter/index.html, src/letter/ recipient page
src/timeline.ts, src/player.ts       replay timing and progressive drawing
src/render.ts                        stroke rendering on canvas
worker/index.ts                      API and /l/<code> routing
scripts/backup.mjs                   JSON backup
```
