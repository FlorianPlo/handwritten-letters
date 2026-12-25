# Link service

Lets visitors of the hosted site send a letter as a link. The browser encrypts the letter exactly like
the files in `dist/letters/`, and uploads only the encrypted file. The code that opens it stays behind
the `#` of the link and never gets here.

**Why like this:** one Cloudflare Worker with an R2 bucket. R2 deletes at once everywhere, costs nothing for
traffic, and all of it fits into the free plan. A small Durable Object counts uploads per day, which
Cloudflare's own rate limits can't do (they only know 10 or 60 seconds).

## What is stored, and for how long

| What | How long |
|---|---|
| The encrypted letter, its expiry date and a SHA-256 of its delete token | 1 year after the last upload, or until the sender deletes it |
| Letters with a 6-digit code: a SHA-256 of a proof of the code, and the number of wrong tries | as long as the letter |
| Upload and report counts per person: a hash of the IP address with a random salt | until the end of the UTC day, then counts and salt are deleted |
| Reports: reason, optional message, and the full link only if the reader ticked the box | 90 days, or until you delete them |
| Hashes of blocked letters | until you unblock them |

The code writes no addresses, tokens or links to a log, and request logs are switched off in `wrangler.jsonc`.
Expired letters can't be opened from that moment on; an hourly job deletes them. (Durable Objects keep an internal
recovery history of up to 30 days, so the owner of the Cloudflare account could in theory restore a deleted day.)

**6-digit codes:** the code is part of the encryption key, and the service only hands out the file to someone who proves
to know it (`X-Pin-Proof`, a slow hash of the link's code and the digits together, so it says nothing about either).
That matters because six digits could be tried out quickly by anyone who has both the link and the file. After 10 wrong
tries in a row the letter stays shut until the sender uploads it again.

**Limits** (`src/config.ts`): 8 MB per letter; per person 5 uploads a minute, 20 a day, 5 reports a day; 2 GB of
uploads a day for everybody together. Reading isn't limited: the free plan stops at 100,000 requests a day,
which stays inside R2's free reads.

**Cost:** R2 has 10 GB free. If somebody used up the 2 GB every day, storage would grow past that after five days,
at about $0.015 per GB and month. To be stricter, lower `DAILY_BYTES`.

## Try it on this computer

Needs Node 22.19 or newer. No Cloudflare account, no login: everything is emulated locally.

```bash
npm install
npm --prefix worker ci
npm run try
```

This builds the site, starts it together with the service, and prints an `https://` address that also works on an
iPad in the same Wi-Fi. Add `/write/`. The certificate is made on your computer, so the browser warns once.
Ctrl+C stops both. For another port: `PORT=5500 npm run try`.

- `npm run links` starts only the service, on `http://127.0.0.1:8787`.
- `npm run test:worker` runs the tests against the real worker code in the same emulation.
- Reached a limit, or want an empty service? Stop it and delete `worker/.wrangler/`.

## Going live

**Not done yet.** Nothing has been created or deployed. All commands run in this folder (`cd worker`).

1. Log in and create the bucket. Cloudflare asks you to enable R2 once in the dashboard, which can need a payment method
   even if you stay in the free part.
   ```bash
   npx wrangler login
   npx wrangler r2 bucket create letter-links
   ```
2. Set the secrets. Wrangler offers to create the worker the first time: say yes.
   ```bash
   # The site that may use the service: only https://name, no path and no / at the end. Several: separate with commas.
   npx wrangler secret put ALLOWED_ORIGINS --env=""
   # Your own password for reports. Make one with: openssl rand -hex 32   (keep it in your password manager)
   npx wrangler secret put ADMIN_TOKEN --env=""
   ```
   There is no salt to set: the service makes a new random one every day.
3. Deploy. The last lines show the address, like `https://letter-links.<your-subdomain>.workers.dev`.
   ```bash
   npm run deploy
   ```
4. Check it. This has to answer `{"error":"not-found"}`:
   ```bash
   curl https://letter-links.<your-subdomain>.workers.dev/letters/$(printf '0%.0s' {1..64})
   ```
5. Tell the site: on GitHub under Settings → Secrets and variables → Actions → **Variables**, add `LINK_API` with that
   address, then run the "Deploy to GitHub Pages" workflow again. On another host, build with
   `VITE_LINK_API=https://… npm run build`.
6. Create a link on the site, open it on another device, and delete it.

To switch it off again, empty `LINK_API` and rebuild. Links that were already sent then stop opening, too.

**Own domain later:** add `"routes": [{ "pattern": "links.example.com", "custom_domain": true }]` to `wrangler.jsonc` (the
domain has to be in the same Cloudflare account), deploy, and change `LINK_API`. If the site itself moves, add its new
address to `ALLOWED_ORIGINS`. Links contain the address of the site, so the old one has to keep working (or redirect).

## Reports

There is no message when a report comes in, so look now and then.

```bash
API=https://letter-links.<your-subdomain>.workers.dev
read -rs ADMIN_TOKEN            # paste it, press Enter; it isn't shown or kept in the shell history
admin() { curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$@"; echo; }

admin "$API/admin/reports"                                  # list; "cursor" is set if there are more: ?cursor=…
admin -X POST   "$API/admin/letters/<hash>/block"           # delete the letter and never accept it again
admin -X DELETE "$API/admin/letters/<hash>/block"           # unblock
admin -X DELETE "$API/admin/letters/<hash>"                 # only delete it
admin -X DELETE "$API/admin/reports/<id>"                   # delete a report
```

`<hash>` is `letter` in the report. Without the link in the report nobody can see what the letter says.
