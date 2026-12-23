#!/usr/bin/env node
// Find a company's public job board on one of the six systems `job-agent scan` reads and, with
// --write, add the best one to portals.yml.
// At most 18 boards per company, each request with a deadline; nothing is written without --write.
//   node scripts/discover.mjs "<Company>" [--slug <board>] [--write] [--json]
// Exit code: 0 a board found, 1 none found (or the company is on the do-not-apply list, or
// the write failed), 2 bad usage.

import { existsSync } from 'node:fs';
import { PATHS, parseArgs, readYaml } from './lib/paths.mjs';
import { MAX_PROBES, SMALL_BOARD, discoverBoards, entryLine, findInPortals, isSlug, portalsEntry, sameCompany, writeToPortals } from './lib/discover.mjs';

const USAGE = `job-agent discover "<Company>" [--slug <board>] [--write] [--json]

Finds the company's public job board on Greenhouse, Ashby, Lever, Workable, SmartRecruiters or Recruitee
(at most ${MAX_PROBES} boards) and shows what it lists. --write adds the best board to
portals.yml; --slug <board> tries one board name you found on the careers page.`;

const SYSTEMS = { greenhouse: 'Greenhouse', ashby: 'Ashby', lever: 'Lever', workable: 'Workable', smartrecruiters: 'SmartRecruiters', recruitee: 'Recruitee' };
const read = (file) => {
  try { return { data: readYaml(file) }; } catch (e) { return { data: null, error: e.message }; }
};

async function main(argv) {
  const args = parseArgs(argv);
  // Switches: `--write Acme` would otherwise take the name as its value.
  for (const flag of ['json', 'write']) if (typeof args[flag] === 'string') { args._.unshift(args[flag]); args[flag] = true; }
  const name = args._.join(' ').replace(/\s+/g, ' ').trim();
  const badSlug = args.slug !== undefined && !isSlug(args.slug);
  if (!name || args.help || badSlug) {
    if (badSlug && name) console.error('--slug takes a board name: letters, digits, dots, dashes and underscores.\n');
    console.log(USAGE);
    return name && args.help && !badSlug ? 0 : 2;
  }

  // The candidate's do-not-apply list: no point finding a board they will never apply to.
  const profile = read(PATHS.profile).data;
  const blocked = (Array.isArray(profile?.blocked_companies) ? profile.blocked_companies : []).some((b) => sameCompany(String(b), name));
  if (blocked) {
    console.log(args.json
      ? JSON.stringify({ company: name, blocked: true, boards: [], best: null, written: false }, null, 2)
      : `${name} is on your do-not-apply list (blocked_companies in profile/profile.yml): not looking for its board.`);
    return 1;
  }

  const hasPortals = existsSync(PATHS.portals);
  const { data: portals, error: portalsError } = hasPortals ? read(PATHS.portals) : { data: null };
  const found = await discoverBoards(name, { slug: args.slug, filters: portals?.filters });
  const best = found.best;
  const entry = best ? portalsEntry(name, best) : null;
  const small = Boolean(best) && best.count <= SMALL_BOARD;
  const already = entry && portals ? findInPortals(portals, entry) : null;

  let written = false;
  let writeError = '';
  if (args.write && best && !already) {
    if (!hasPortals) writeError = 'No portals.yml yet: run `job-agent init` first.';
    else if (portalsError) writeError = `portals.yml doesn't parse (${portalsError}); fix it first.`;
    else {
      const note = small ? `verify: only ${best.count} open role${best.count === 1 ? '' : 's'}, confirm this board is ${name}'s` : '';
      try { written = writeToPortals(PATHS.portals, entry, note).written; } catch (e) { writeError = e.message; }
    }
  }

  if (args.json) {
    const strip = ({ url, ...b }) => b;
    console.log(JSON.stringify({
      company: name, slugs: found.slugs, requests: found.tried.length,
      boards: found.boards.map(strip), empty: found.empty.map(strip), errors: found.errors.map(strip),
      best: best ? { ...strip(best), small } : null, entry, already, written, write_error: writeError || null,
    }, null, 2));
  } else {
    const label = (b) => `${b.ats.padEnd(15)} ${b.slug}`;
    const asked = Object.entries(SYSTEMS).filter(([ats]) => found.tried.some((b) => b.ats === ats)).map(([, system]) => system);
    const rows = [`${name}: tried ${found.slugs.join(', ')} on ${new Intl.ListFormat('en-GB').format(asked)}`, ''];
    for (const b of found.boards) {
      const match = b.matching === null ? '' : `, ${b.matching} match your filters`;
      rows.push(`  ${label(b)}  ${b.count} open role${b.count === 1 ? '' : 's'}${match}`);
      if (b.titles.length) rows.push(`  ${''.padEnd(15)} e.g. ${b.titles.join('; ')}`);
    }
    for (const b of found.empty) rows.push(`  ${label(b)}  exists, no open roles`);
    for (const b of found.errors) rows.push(`  ${label(b)}  couldn't read it: ${b.error}`);
    if (!best) {
      rows.push(`No public board found for ${name}. It may use another system or another board name: open its careers page, follow a job link, and try the board name in that link with --slug <board>.`);
    } else {
      rows.push('', `Best: ${best.ats} / ${best.slug}`);
      if (small) rows.push(`Only ${best.count} open role${best.count === 1 ? '' : 's'}: a board this small may belong to another company with the same name. Confirm the titles are ${name}'s before relying on it.`);
      if (already) {
        const same = already.ats === entry.ats && String(already.board).toLowerCase() === entry.board.toLowerCase();
        rows.push(same
          ? `Already in portals.yml: ${already.name} on ${already.ats} / ${already.board}.`
          : `portals.yml already has ${already.name} on ${already.ats} / ${already.board}. If the company moved, change that line by hand.`);
      } else if (written) {
        rows.push('Added to portals.yml:', entryLine(entry), 'The next job-agent scan reads it.');
      } else if (!args.write) {
        rows.push('The portals.yml line (add it with --write):', entryLine(entry));
      }
    }
    console.log(rows.join('\n'));
  }
  if (writeError) console.error(writeError);
  return !best || writeError ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
