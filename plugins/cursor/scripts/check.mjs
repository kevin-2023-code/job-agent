#!/usr/bin/env node
// Is a posting still open? Asks the ATS's own public API (Greenhouse, Lever, Ashby,
// SmartRecruiters, Workable, Recruitee): no page scraping, no browser. Prints the status,
// the posting's title, company, place, date and age, the employer's link, and how often
// this company and role came up in earlier scans (data/pipeline.md, data/seen.json).
//   node scripts/check.mjs <url>… [--json]
// Exit code: 0 open, 1 closed, 2 unknown (also for a link it can't check); the highest of several.

import { PATHS, parseArgs, readYaml } from './lib/paths.mjs';
import { EXIT, checkPosting, formatCheck, readHistory, withHistory } from './lib/liveness.mjs';

const args = parseArgs(process.argv.slice(2));
// A switch: `--json <url>` would otherwise take the link as its value.
if (typeof args.json === 'string') { args._.unshift(args.json); args.json = true; }

const urls = args._;
if (!urls.length || args.help) {
  console.log(`job-agent check <url>… [--json]

Is a posting still open? Asks the ATS's public API, never the page:
Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Recruitee links.
Quote each link: job-agent check 'https://jobs.lever.co/acme/1234abcd'

Exit code: 0 open, 1 closed, 2 unknown; of several links, the highest. "closed" needs
the vendor's own word; anything less is "unknown". --json gives a list for several.`);
  process.exitCode = urls.length || args.help ? 0 : EXIT.unknown;
} else {
  let portals = null;
  try { portals = readYaml(PATHS.portals); } catch { portals = null; } // a broken portals.yml only costs the company name
  const history = readHistory({ seen: PATHS.seen, pipeline: PATHS.pipeline });
  const results = [];
  for (const url of urls) { // one after another: Workable takes no more
    const result = withHistory(await checkPosting(url, { portals }), history);
    results.push(result);
    if (!args.json) console.log(`${results.length > 1 ? '\n' : ''}${urls.length > 1 ? `${url}\n` : ''}${formatCheck(result, { maxAgeDays: Number(portals?.filters?.max_age_days) || 0 })}`);
  }
  if (args.json) console.log(JSON.stringify(urls.length > 1 ? results : results[0], null, 2));
  process.exitCode = Math.max(...results.map((r) => EXIT[r.status] ?? EXIT.unknown));
}
