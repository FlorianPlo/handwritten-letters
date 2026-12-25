/**
 * `npm run try`: the site as it would be hosted, together with the link service, both on this computer.
 * Reachable over https in the same Wi-Fi, because browsers only encrypt on https (or on localhost).
 * Ctrl+C stops both. Another port: PORT=5443 npm run try
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const worker = join(root, 'worker');
const port = process.env.PORT || '5443';
const vite = join(root, 'node_modules/vite/bin/vite.js');
const wrangler = join(worker, 'node_modules/wrangler/bin/wrangler.js');

const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (!existsSync(wrangler)) fail('Run this once first: npm --prefix worker ci');

const taken = () =>
  new Promise((done) => {
    const s = createConnection(8787, '127.0.0.1');
    s.once('connect', () => (s.destroy(), done(true)));
    s.once('error', () => done(false));
  });
if (await taken()) fail('Port 8787 is in use. Is "npm run links" still running? Stop it first.');

const running = [];
let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  // Own process groups (see detached), so that the helpers they started end as well.
  for (const p of running) {
    try {
      process.kill(-p.pid, 'SIGTERM');
    } catch {
      p.kill(); // Windows has no process groups
    }
  }
  setTimeout(() => process.exit(code), 500);
};
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop());

const start = (args, cwd, stdio = 'inherit') => {
  const p = spawn(process.execPath, args, { cwd, stdio: ['ignore', stdio, 'inherit'], detached: true, env: { ...process.env, VITE_LINK_API: '/link-api' } });
  running.push(p);
  return p;
};

const build = start([vite, 'build', '--mode', 'try'], root);
const built = await new Promise((done) => build.on('exit', done));
if (built !== 0) stop(1);
else {
  running.length = 0;
  start([wrangler, 'dev', '--env', 'local', '--ip', '127.0.0.1', '--port', '8787'], worker, 'ignore').on('exit', () => stop(1));
  for (let i = 0; i < 60 && !stopping && !(await taken()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!stopping) {
    start([vite, 'preview', '--mode', 'try', '--host', '--strictPort', '--port', port], root).on('exit', () => stop(1));
    console.log(`\nOpen the https address below on any device in this Wi-Fi, add /write/, and accept the warning about the certificate.\nCtrl+C stops everything.\n`);
  }
}
