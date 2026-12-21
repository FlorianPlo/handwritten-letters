// Copies every saved letter and every draft from the running dev server into backups/<timestamp>/.
// Usage: npm run backup            (server must be running: npm run dev)
//        BASE=http://localhost:5173 npm run backup
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const vars = await readFile(join(root, '.dev.vars'), 'utf8');
const password = vars.match(/^ADMIN_PASSWORD=(.*)$/m)?.[1]?.trim();
if (!password) throw new Error('ADMIN_PASSWORD missing in .dev.vars');

const candidates = process.env.BASE ? [process.env.BASE] : ['http://localhost:5180', 'http://localhost:5173'];
const headers = { Authorization: `Bearer ${password}` };

async function get(base, path) {
  const res = await fetch(`${base}/danke/api/admin/${path}`, { headers });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

let base;
for (const c of candidates) {
  try {
    await get(c, 'letters');
    base = c;
    break;
  } catch {}
}
if (!base) {
  console.error(`No dev server reachable at ${candidates.join(' or ')}. Start it with: npm run dev`);
  process.exit(1);
}

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const dir = join(root, 'backups', stamp);
await mkdir(join(dir, 'letters'), { recursive: true });
await mkdir(join(dir, 'drafts'), { recursive: true });

const metas = await get(base, 'letters');
for (const m of metas) {
  const letter = await get(base, `letters/${m.id}`);
  await writeFile(join(dir, 'letters', `${m.id}.json`), JSON.stringify(letter));
}
const drafts = await get(base, 'drafts');
for (const d of drafts) await writeFile(join(dir, 'drafts', `${d.slug}.json`), JSON.stringify(d));

console.log(`Saved ${metas.length} letters and ${drafts.length} drafts to backups/${stamp}/`);
