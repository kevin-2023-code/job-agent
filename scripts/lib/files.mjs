// Files more than one command may change: an agent runs commands side by side, and a scheduled run can
// overlap a session.

import { closeSync, mkdirSync, openSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']); // Windows, while something else has the file open

/** Write a file whole or not at all, so nobody reads half of it. A link stays a link, a private file private. */
export function writeWhole(file, data) {
  let [to, mode] = [file, 0o666];
  try { to = realpathSync(file); mode = statSync(to).mode; } catch { /* a new file */ }
  mkdirSync(dirname(to), { recursive: true });
  const tmp = join(dirname(to), `.${basename(to)}.${process.pid}.tmp`);
  try {
    writeFileSync(tmp, data, { mode });
    for (let tries = 1; ; tries++) {
      try { renameSync(tmp, to); return; } catch (e) { if (!BUSY.has(e.code) || tries > 10) throw e; }
      pause(50);
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}

/**
 * Until this command ends, no other one that holds the file changes it: what it reads is still so when it
 * writes. Commands take turns, a few milliseconds each; what a killed one left behind is cleared away.
 */
export function hold(file, { waitMs = 15_000, leftMs = 10_000 } = {}) {
  const lock = `${file}.lock`;
  mkdirSync(dirname(lock), { recursive: true });
  for (const until = Date.now() + waitMs; ;) {
    try { closeSync(openSync(lock, 'wx')); break; } catch (e) {
      if (e.code !== 'EEXIST' && !(process.platform === 'win32' && BUSY.has(e.code))) throw e;
      const since = statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now();
      if (Math.abs(Date.now() - since) > leftMs) rmSync(lock, { force: true }); // a clock may have been set back
      else if (Date.now() > until) throw new Error(`${file} is in use by another command. Nothing was changed: try again.`);
      else pause(10 + Math.random() * 20);
    }
  }
  process.on('exit', () => rmSync(lock, { force: true }));
}
