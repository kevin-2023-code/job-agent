// Files more than one command may change: an agent runs commands side by side, and a scheduled run can
// overlap a session.

import { randomUUID } from 'node:crypto';
import { accessSync, chmodSync, chownSync, constants, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, join } from 'node:path';

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']); // Windows, while something else has the file open
const mine = new Map(); // the locks this command holds, each with what it wrote in it

/** Write a file whole or not at all, so nobody reads half of it. A link stays a link, and the file its owner's. */
export function writeWhole(file, data) {
  let to = file;
  let was = null;
  try { to = realpathSync(file); was = statSync(to); } catch { /* a new file */ }
  if (was) try { accessSync(to, constants.W_OK); } catch { throw new Error(`${file} is read-only. Nothing was changed.`); }
  const lock = `${file}.lock`;
  if (mine.has(lock) && read(lock) !== mine.get(lock)) throw new Error(`${file} was changed by another command while this one stood still. Nothing was written: try again.`);
  mkdirSync(dirname(to), { recursive: true });
  const tmp = join(dirname(to), `.${basename(to)}.${process.pid}.tmp`);
  try {
    writeFileSync(tmp, data, { mode: was ? 0o600 : 0o666 });
    if (was) {
      try { chownSync(tmp, was.uid, was.gid); } catch { /* only the administrator can give a file away */ }
      chmodSync(tmp, was.mode);
    }
    for (let tries = 1; ; tries++) {
      try { renameSync(tmp, to); return; } catch (e) { if (!BUSY.has(e.code) || tries > 10) throw e; }
      pause(50);
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}

// --- one command at a time -----------------------------------------------------------------------

const read = (lock) => { try { return readFileSync(lock, 'utf8'); } catch { return null; } };
function take(lock, words) {
  try { writeFileSync(lock, words, { flag: 'wx' }); return true; } catch (e) {
    if (e.code !== 'EEXIST' && !(process.platform === 'win32' && BUSY.has(e.code))) throw e;
    return false;
  }
}
const drop = (lock) => { try { rmSync(lock, { force: true }); } catch { /* Windows: someone is reading it, and will clear it */ } };
// Has the command that wrote this ended? Another computer's, or one that hasn't written its name yet, may be running.
function ended(words) {
  const [pid, host] = words.split(' ');
  if (!(pid > 0) || host !== hostname()) return false;
  try { process.kill(Number(pid), 0); return false; } catch (e) { return e.code === 'ESRCH'; }
}
// Only one command clears a lock away, and only the one it saw: another may have cleared that and put its own there since.
function clear(lock, left) {
  const right = `${lock}.clear`;
  if (!take(right, `${process.pid} ${hostname()}`)) {
    if (ended(read(right) ?? '')) drop(right);
    return;
  }
  if (read(lock) === left) drop(lock);
  drop(right);
}

/**
 * Until this command ends, no other one that holds the file changes it: what it reads is still so when it
 * writes. Commands take turns, a few milliseconds each. What a killed one left behind is cleared away once it
 * has been there for `leftMs` of waiting (a tenth of it when its command is known to have ended): no clock is
 * asked, as a shared folder's may differ from this computer's.
 */
export function hold(file, { waitMs = 15_000, leftMs = 10_000 } = {}) {
  const lock = `${file}.lock`;
  if (mine.has(lock)) return;
  const words = `${process.pid} ${hostname()} ${randomUUID()}`;
  mkdirSync(dirname(lock), { recursive: true });
  for (let [waited, last, since] = [0, '', 0]; !take(lock, words);) {
    const now = read(lock);
    if (now !== null && now !== last) [last, since] = [now, waited];
    else if (now !== null && waited - since > (ended(now) ? leftMs / 10 : leftMs)) clear(lock, now);
    if (waited > waitMs) throw new Error(`${file} is in use by another command. Nothing was changed: try again. If no other one is running, delete ${lock}.`);
    const ms = 10 + Math.random() * 20;
    pause(ms);
    waited += ms;
  }
  mine.set(lock, words);
  process.on('exit', () => { if (read(lock) === words) drop(lock); });
}
