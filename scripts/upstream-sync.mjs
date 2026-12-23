#!/usr/bin/env node
// Maintainers only: what changed in the upstream open-source project since the commit we
// last ported, and where each change goes in Job Agent (distribution/upstream.json).
//
//   node scripts/upstream-sync.mjs            fetch upstream, print the port checklist, write .upstream/PORT.md
//   node scripts/upstream-sync.mjs --diff     also print each changed file's diff
//   node scripts/upstream-sync.mjs --mark     after porting: record upstream HEAD as synced
//
// It never edits a skill: porting is a judgement (tool names, local markers, Job Agent's
// own words), done by hand or with the repo's `upstream-port` skill (.claude/skills/).
// Not shipped: the plugins and the npm package leave this file out.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_FILE = join(ROOT, 'distribution', 'upstream.json');
const CACHE = join(ROOT, '.upstream');
const CHECKOUT = join(CACHE, 'source');
const argv = process.argv.slice(2);

const config = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));

function git(args, cwd = CHECKOUT) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout;
}

/** The Job Agent files an upstream path maps to; null when nothing maps it yet. */
export function targetsFor(path, cfg = config) {
  if (cfg.ignore.includes(path)) return [];
  if (cfg.map[path]) return cfg.map[path];
  const dir = Object.keys(cfg.map).filter((k) => k.endsWith('/') && path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  if (dir) return cfg.map[dir];
  const market = /^modes\/([^/]+)\//.exec(path)?.[1];
  if (market && cfg.markets.includes(market)) return [cfg.marketTarget];
  return null;
}

function fetchUpstream() {
  mkdirSync(CACHE, { recursive: true });
  if (!existsSync(join(CHECKOUT, '.git'))) {
    console.log(`clone ${config.repo}`);
    const r = spawnSync('git', ['clone', '--filter=blob:none', '--quiet', config.repo, CHECKOUT], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
  } else {
    git(['fetch', '--quiet', 'origin']);
    git(['reset', '--quiet', '--hard', 'origin/HEAD']);
  }
}

function main() {
  fetchUpstream();
  const head = git(['rev-parse', 'HEAD']).trim();
  const version = existsSync(join(CHECKOUT, 'VERSION')) ? readFileSync(join(CHECKOUT, 'VERSION'), 'utf8').split(/\s/)[0] : '';
  const since = config.synced.commit;

  if (argv.includes('--mark')) {
    // Only this block is written, so the rest of the file keeps its one line per mapped file.
    const synced = JSON.stringify({ commit: head, version, date: new Date().toISOString().slice(0, 10) }, null, 2).replace(/\n/g, '\n  ');
    writeFileSync(CONFIG_FILE, readFileSync(CONFIG_FILE, 'utf8').replace(/"synced": \{[^}]*\}/, () => `"synced": ${synced}`));
    console.log(`synced → ${head.slice(0, 12)} (${version})`);
    return;
  }
  if (head === since) { console.log(`Up to date with upstream ${version} (${head.slice(0, 12)}).`); return; }

  const changed = git(['diff', '--name-status', `${since}..${head}`, '--', ...config.watch]).trim().split('\n').filter(Boolean)
    .map((line) => { const [status, ...paths] = line.split('\t'); return { status: status[0], path: paths.at(-1) }; });
  const log = git(['log', '--oneline', '--no-merges', `${since}..${head}`, '--', ...config.watch]).trim();

  const byTarget = new Map();
  const unmapped = [];
  for (const c of changed) {
    const targets = targetsFor(c.path);
    if (targets === null) { unmapped.push(c); continue; }
    for (const t of targets) byTarget.set(t, [...(byTarget.get(t) ?? []), c]);
  }

  const lines = [
    `# Upstream port: ${config.synced.version} (${since.slice(0, 12)}) → ${version} (${head.slice(0, 12)})`,
    '',
    `${changed.length} changed upstream file(s). Port the substance in Job Agent's own words (rules: .claude/skills/upstream-port/SKILL.md), then run \`npm test\`, \`npm run gen:plugins\` and \`node scripts/upstream-sync.mjs --mark\`.`,
    '',
    '## By Job Agent file',
    '',
    ...[...byTarget.entries()].sort().flatMap(([target, cs]) => [`- [ ] \`${target}\``, ...cs.map((c) => `  - ${c.status} \`${c.path}\``)]),
    '',
  ];
  if (unmapped.length) {
    lines.push('## Not mapped yet (a new upstream feature: decide where it goes, add it to distribution/upstream.json)', '', ...unmapped.map((c) => `- [ ] ${c.status} \`${c.path}\``), '');
  }
  if (changed.some((c) => c.path === 'LICENSE')) lines.push('## LICENSE changed', '', 'Update THIRD_PARTY_NOTICES.md with the new notice.', '');
  lines.push('## Upstream commits', '', '```', log, '```', '');

  if (argv.includes('--diff')) {
    lines.push('## Diffs', '');
    for (const c of changed) lines.push(`### ${c.path}`, '', '```diff', git(['diff', `${since}..${head}`, '--', c.path]).trim(), '```', '');
  }
  const out = lines.join('\n');
  writeFileSync(join(CACHE, 'PORT.md'), out);
  console.log(out);
  console.log(`(written to ${join(CACHE, 'PORT.md')})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
