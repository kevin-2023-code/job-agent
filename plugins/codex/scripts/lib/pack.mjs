// The installed copy of job-agent in ~/.job-agent: what the skills run, and what the daily
// run starts. `job-agent install` makes it; `job-agent schedule install` makes it too when it
// runs from a temporary npx copy, so the schedule never points into a cache that gets cleaned.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from './paths.mjs';

export const PACK_HOME = join(homedir(), '.job-agent');
const DIRS = ['bin', 'scripts', 'templates', 'examples', 'docs', 'skills', 'assets'];
const FILES = ['AGENTS.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'package.json'];

/** True when this copy runs from npm's temporary npx cache. */
export const isNpxCopy = (root = PKG_ROOT) => /[\\/]_npx[\\/]/.test(root);

export function copyPack(from = PKG_ROOT, to = PACK_HOME) {
  if (from === to) return;
  for (const d of DIRS) {
    if (!existsSync(join(from, d))) continue;
    rmSync(join(to, d), { recursive: true, force: true });
    cpSync(join(from, d), join(to, d), { recursive: true });
  }
  for (const f of FILES) if (existsSync(join(from, f))) copyFileSync(join(from, f), join(to, f));
  // Maintainers only; not part of an install.
  rmSync(join(to, 'scripts', 'upstream-sync.mjs'), { force: true });
  // `job-agent agent` reads the agent registry.
  mkdirSync(join(to, 'distribution'), { recursive: true });
  copyFileSync(join(from, 'distribution', 'agents.json'), join(to, 'distribution', 'agents.json'));
}
