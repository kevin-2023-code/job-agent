#!/usr/bin/env node
// Scan the public job boards in portals.yml for new matching postings.
//   node scripts/scan.mjs [--company <name>] [--days <n>] [--all] [--json] [--dry-run]

import { writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PATHS, readYaml, parseArgs, today } from './lib/paths.mjs';
import { FETCHERS } from './lib/boards.mjs';
import { matchesFilters, unknownPlaces } from './lib/match.mjs';
import { readList } from './lib/apply-list.mjs';
import { linkKey } from './lib/liveness.mjs';
import { readTracker } from './lib/tracker.mjs';
import { readSeen, rememberSeen, seenId, formatSeen } from './lib/seen.mjs';

const args = parseArgs(process.argv.slice(2));
const portals = readYaml(PATHS.portals);
if (!portals) {
  console.error('No portals.yml. Run `job-agent init`, then edit portals.yml.');
  process.exit(1);
}

const filters = { ...(portals.filters ?? {}) };
if (args.days) filters.max_age_days = Number(args.days);

let companies = portals.companies ?? [];
if (typeof args.company === 'string') {
  const want = args.company.toLowerCase();
  companies = companies.filter((c) => c.name?.toLowerCase().includes(want) || c.board?.toLowerCase() === want);
  if (!companies.length) { console.error(`No company matching "${args.company}" in portals.yml`); process.exit(1); }
}

let seenList;
try { seenList = readSeen(PATHS.seen); } catch (e) { console.error(e.message); process.exit(1); }
const seen = new Set(seenList.map(seenId).filter(Boolean));
// A role in the tracker or on the to-apply list isn't new, whichever link it was saved under.
const known = new Set([...readTracker(), ...readList()].map((r) => r.url).filter(Boolean).map(linkKey));

const results = [];
const errors = [];
const elsewhere = new Map(); // places left out because this script doesn't know where they are
const CONCURRENCY = 4;
let i = 0;
async function worker() {
  while (i < companies.length) {
    const c = companies[i++];
    const fetcher = FETCHERS[c.ats];
    if (!fetcher || !c.board) { errors.push({ company: c.name, error: fetcher ? 'no board name' : `unknown ats "${c.ats}"` }); continue; }
    try {
      const jobs = await fetcher(c);
      const matched = jobs.filter((j) => matchesFilters(j, filters));
      const fresh = matched.filter((j) => args.all || (!seen.has(j.id) && !known.has(linkKey(j.url))));
      for (const { place, postings } of unknownPlaces(jobs, filters)) elsewhere.set(place, (elsewhere.get(place) ?? 0) + postings);
      results.push({ company: c.name, total: jobs.length, matched: matched.length, fresh });
    } catch (e) {
      errors.push({ company: c.name, error: e.status === 404 ? 'board not found (404): check the board name or ATS' : e.message });
    }
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));
results.sort((a, b) => a.company.localeCompare(b.company));

const fresh = results.flatMap((r) => r.fresh);
const unknown = [...elsewhere].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

if (args.json) {
  console.log(JSON.stringify({ date: today(), results: results.map(({ fresh, ...r }) => ({ ...r, new: fresh.length })), new: fresh, unknown_places: unknown.map(([place, postings]) => ({ place, postings })), errors }, null, 2));
} else {
  for (const r of results) console.log(`${r.company.padEnd(22)} ${String(r.total).padStart(5)} open  ${String(r.matched).padStart(4)} match  ${String(r.fresh.length).padStart(4)} new`);
  for (const e of errors) console.log(`${String(e.company).padEnd(22)} ERROR ${e.error}`);
  const empty = results.filter((r) => !r.total).map((r) => r.company);
  if (empty.length) console.log(`\nNothing listed at ${empty.join(', ')}. Not hiring, or moved to another job system: \`job-agent discover "<Company>"\` looks.`);
  if (unknown.length) {
    console.log(`\nLeft out, because this script can't tell where they are: ${unknown.slice(0, 8).map(([p, n]) => `${p} (${n})`).join(', ')}${unknown.length > 8 ? ` and ${unknown.length - 8} more` : ''}. A place the candidate wants goes into \`locations\` by name.`);
  }
  console.log(`\n${fresh.length} new posting(s)${args['dry-run'] ? ' (dry run, nothing written)' : fresh.length ? ` → ${PATHS.pipeline}` : ''}`);
}

if (!args['dry-run'] && fresh.length) {
  mkdirSync(dirname(PATHS.pipeline), { recursive: true });
  if (!existsSync(PATHS.pipeline)) {
    writeFileSync(PATHS.pipeline, '# Pipeline\n\nNew postings from `job-agent scan`, one block per scan, newest postings first. Triage with the job-evaluate skill.\n');
  }
  const lines = fresh
    .sort((a, b) => (b.posted || '').localeCompare(a.posted || ''))
    .map((j) => `- [ ] **${j.company}** — [${j.title}](${j.url}) · ${j.location || 'location n/a'}${j.posted ? ` · posted ${j.posted}` : ''}${j.salary ? ` · ${j.salary}` : ''}`);
  appendFileSync(PATHS.pipeline, `\n## Scan ${today()}\n\n${lines.join('\n')}\n`);
  writeFileSync(PATHS.seen, formatSeen(rememberSeen(seenList, fresh, today())));
}
if (errors.length && !results.length) process.exit(1);
