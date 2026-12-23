#!/usr/bin/env node
// Is a posting still open? Asks the ATS's own public API (Greenhouse, Lever, Ashby,
// SmartRecruiters, Workable, Recruitee): no page scraping, no browser. Prints the status,
// the posting's title, company, place, date and age, the employer's link, and how often
// this company and role came up in earlier scans (data/pipeline.md, data/seen.json).
//   node scripts/check.mjs <url> [--json]
// Exit code: 0 open, 1 closed, 2 unknown (also for a link it can't check).

import { PATHS, parseArgs, readYaml } from './lib/paths.mjs';
import { EXIT, checkPosting, formatCheck, readHistory, withHistory } from './lib/liveness.mjs';

const args = parseArgs(process.argv.slice(2));
// A switch: `--json <url>` would otherwise take the link as its value.
if (typeof args.json === 'string') { args._.unshift(args.json); args.json = true; }

const url = args._[0];
if (!url || args.help) {
  console.log(`job-agent check <url> [--json]

Is a posting still open? Asks the ATS's public API, never the page:
Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Recruitee links.
Quote the link: job-agent check 'https://jobs.lever.co/acme/1234abcd'

Exit code: 0 open, 1 closed, 2 unknown. "closed" needs the vendor's own word;
anything less is "unknown".`);
  process.exitCode = url ? 0 : EXIT.unknown;
} else {
  let portals = null;
  try { portals = readYaml(PATHS.portals); } catch { portals = null; } // a broken portals.yml only costs the company name
  const result = withHistory(await checkPosting(url, { portals }), readHistory({ seen: PATHS.seen, pipeline: PATHS.pipeline }));
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else console.log(formatCheck(result, { maxAgeDays: Number(portals?.filters?.max_age_days) || 0 }));
  process.exitCode = EXIT[result.status] ?? EXIT.unknown;
}
