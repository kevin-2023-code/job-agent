#!/usr/bin/env node
// Scan the public job boards in portals.yml for new matching postings.
//   node scripts/scan.mjs [--company <name>] [--days <n>] [--all] [--json] [--dry-run]

import { writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PATHS, readYaml, parseArgs, today } from './lib/paths.mjs';
import { FETCHERS } from './lib/boards.mjs';
import { hold, writeWhole } from './lib/files.mjs';
import { listOf, matchesFilters, strangePlaces, unknownPlaces } from './lib/match.mjs';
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
// "title_include: engineer, data" is two words, while "Berlin, Germany" is one place.
for (const key of ['title_include', 'title_exclude']) if (typeof filters[key] === 'string') filters[key] = filters[key].split(',');
if (args.days) filters.max_age_days = Number(args.days);
const maxAge = Number(filters.max_age_days) || 0;

// `name: 1800` is a number to a YAML reader, and a company may have no name yet.
let companies = (Array.isArray(portals.companies) ? portals.companies : []).filter((c) => c && typeof c === 'object')
  .map((c) => ({ ...c, name: String(c.name ?? c.board ?? 'a company without a name'), board: String(c.board ?? '') }));
if (typeof args.company === 'string') {
  const want = args.company.toLowerCase();
  companies = companies.filter((c) => c.name.toLowerCase().includes(want) || c.board.toLowerCase() === want);
  if (!companies.length) { console.error(`No company matching "${args.company}" in portals.yml`); process.exit(1); }
}

let seenList;
try { seenList = readSeen(PATHS.seen); } catch (e) { console.error(e.message); process.exit(1); }
const seen = new Set(seenList.map(seenId).filter(Boolean));
// A role in the tracker or on the to-apply list isn't new, whichever link it was saved under.
let onFile;
try { onFile = [...readTracker(), ...readList()]; } catch (e) { console.error(e.message); process.exit(1); }
const known = new Set(onFile.map((r) => r.url).filter(Boolean).map(linkKey));

const results = [];
const errors = [];
const elsewhere = new Map(); // places left out because this script doesn't know where they are
let strange = listOf(filters.locations); // places asked for that no posting is in and this script doesn't know
const CONCURRENCY = 4;
// An agent's shell often stops a command after two minutes, and what it had found would be lost.
const until = Date.now() + 100_000;
let i = 0;
async function worker() {
  while (i < companies.length) {
    const c = companies[i++];
    const fetcher = FETCHERS[c.ats];
    if (!fetcher || !c.board) { errors.push({ company: c.name, error: fetcher ? 'no board name' : `unknown ats "${c.ats}"` }); continue; }
    try {
      const jobs = await fetcher(c, { until });
      const matched = jobs.filter((j) => matchesFilters(j, filters));
      const fresh = matched.filter((j) => args.all || (!seen.has(j.id) && !known.has(linkKey(j.url))));
      strange = strangePlaces(jobs, strange);
      for (const { place, postings } of unknownPlaces(jobs, filters)) elsewhere.set(place, (elsewhere.get(place) ?? 0) + postings);
      const older = maxAge ? jobs.filter((j) => matchesFilters(j, { ...filters, max_age_days: 0 })).length - matched.length : 0;
      results.push({ company: c.name, total: jobs.length, unread: jobs.unread, matched: matched.length, older, fresh });
    } catch (e) {
      const why = { 404: 'board not found (404): check the board name or ATS', 429: 'too many requests just now (429): the next scan asks again' };
      errors.push({ company: c.name, error: why[e.status] ?? e.message, ...(e.host ? { host: e.host } : {}), ...(e.late ? { late: true } : {}) });
    }
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));
results.sort((a, b) => a.company.localeCompare(b.company));

let problem = '';
if (!args['dry-run'] && results.some((r) => r.fresh.length)) {
  try { save(); } catch (e) { problem = e.message; } // what was found is shown all the same
}
const fresh = results.flatMap((r) => r.fresh);
const unknown = [...elsewhere].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
if (!results.length) strange = [];

if (args.json) {
  console.log(JSON.stringify({ date: today(), results: results.map(({ fresh, ...r }) => ({ ...r, new: fresh.length })), new: fresh, unknown_places: unknown.map(([place, postings]) => ({ place, postings })), unknown_filters: strange, errors }, null, 2));
} else {
  for (const r of results) console.log(`${r.company.padEnd(22)} ${String(r.total).padStart(5)} open  ${String(r.matched).padStart(4)} match  ${String(r.fresh.length).padStart(4)} new${r.older ? `   (${r.older} more, older than ${maxAge} days)` : ''}${r.unread ? `   (${r.unread} more postings not read)` : ''}`);
  for (const e of errors) console.log(`${String(e.company).padEnd(22)} ERROR ${e.error}`);
  // A vendor that is slow today is no network setting, unless nobody answered.
  const unreached = [...new Set(errors.filter((e) => !e.late || !results.length).map((e) => e.host).filter(Boolean))].sort();
  if (unreached.length) console.log(`\nNot reached: ${unreached.join(', ')}. An agent in the cloud or in a sandbox needs its network settings to allow them.`);
  const empty = results.filter((r) => !r.total).map((r) => r.company);
  if (empty.length) console.log(`\nNothing listed at ${empty.join(', ')}. Not hiring, or moved to another job system: \`job-agent discover "<Company>"\` looks.`);
  if (unknown.length) {
    console.log(`\nLeft out, because this script can't tell where they are: ${unknown.slice(0, 8).map(([p, n]) => `${p} (${n})`).join(', ')}${unknown.length > 8 ? ` and ${unknown.length - 8} more` : ''}. A place the candidate wants goes into \`locations\` by name.`);
  }
  if (strange.length) console.log(`\nNo posting and no place this script knows is called ${strange.map((l) => `"${l}"`).join(', ')}, as \`locations\` in portals.yml has it: check the spelling, or give its English name.`);
  console.log(`\n${fresh.length} new posting(s)${args['dry-run'] ? ' (dry run, nothing written)' : fresh.length && !problem ? ` → ${PATHS.pipeline}` : ''}`);
}
if (problem) console.error(`Not saved: ${problem}`);
if (problem || (errors.length && !results.length)) process.exit(1);

// The new postings into data/pipeline.md and data/seen.json, without those another scan has put there since.
function save() {
  hold(PATHS.seen);
  const before = readSeen(PATHS.seen);
  const already = new Set(before.map(seenId));
  if (!args.all) for (const r of results) r.fresh = r.fresh.filter((j) => !already.has(j.id));
  const fresh = results.flatMap((r) => r.fresh);
  if (!fresh.length) return;
  if (!existsSync(PATHS.pipeline)) {
    writeFileSync(PATHS.pipeline, '# Pipeline\n\nNew postings from `job-agent scan`, one block per scan, newest postings first. Triage with the job-evaluate skill.\n');
  }
  // The board's words, which can't close the link they stand in and open another.
  const text = (s) => s.replace(/[[\]<>]/g, (c) => ({ '[': '(', ']': ')', '<': '‹', '>': '›' }[c]));
  const link = (url) => url.replace(/[()<>[\]]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const lines = fresh
    .sort((a, b) => (b.posted || '').localeCompare(a.posted || ''))
    .map((j) => `- [ ] **${text(j.company)}** — ${j.url ? `[${text(j.title)}](${link(j.url)})` : text(j.title)} · ${text(j.location) || 'location n/a'}${j.posted ? ` · posted ${j.posted}` : ''}${j.salary ? ` · ${j.salary}` : ''}`);
  appendFileSync(PATHS.pipeline, `\n## Scan ${today()}\n\n${lines.join('\n')}\n`);
  writeWhole(PATHS.seen, formatSeen(rememberSeen(before, fresh, today())));
}
