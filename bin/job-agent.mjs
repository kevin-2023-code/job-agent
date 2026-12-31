#!/usr/bin/env node
// job-agent <command> [args]
//   install   skills + TrueInterview MCP + sign-in for every agent on this machine
//   uninstall undo install
//   where     print the workspace folder
//   init      create the workspace from the examples (never overwrites)
//   scan      new postings at the companies in portals.yml
//   check     is a posting still open (public ATS APIs)
//   discover  find a company's job board and add it to portals.yml
//   track     the local application tracker
//   list      the local to-apply list
//   agent     setup steps and the setup message for one agent
//   download  save the résumé file TrueInterview linked, so a browser can attach it
//   facts     is everything in a CV, letter or answer in the candidate's own records
//   pdf       Markdown CV or letter → HTML + PDF
//   kb        search or index knowledge/
//   schedule  run the job search every day with your agent CLI
//   doctor    check the setup

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { throughProxy } from '../scripts/lib/net.mjs';
import { PKG_ROOT, WORKSPACE } from '../scripts/lib/paths.mjs';

const COMMANDS = { changed: 'changed.mjs', install: 'install.mjs', uninstall: 'install.mjs', init: 'setup.mjs', setup: 'setup.mjs', scan: 'scan.mjs', check: 'check.mjs', discover: 'discover.mjs', track: 'track.mjs', list: 'apply-list.mjs', agent: 'agent-setup.mjs', download: 'download.mjs', facts: 'facts.mjs', pdf: 'cv-pdf.mjs', kb: 'kb.mjs', schedule: 'schedule.mjs', doctor: 'doctor.mjs' };
const WEB = new Set(['scan', 'check', 'discover', 'download']); // the ones that fetch
// How each command is used. Asking (`--help`) never runs one: `install --help` once installed, and
// `uninstall --help` removed. check, discover, download and facts print their own.
const USAGE = {
  install: `job-agent install [--agents claude,codex,...] [--local | --connect] [--no-login] [--schedule 9:00] [--dry-run]

Sets up every agent found on this computer: the skills, the TrueInterview connection and its sign-in.
  --agents     only these agents
  --local      the skills only, without TrueInterview; later installs keep to it
  --connect    connect TrueInterview after an earlier --local
  --no-login   leave the sign-in for later
  --schedule   also set up the daily run, at this time
  --dry-run    say what it would do and change nothing`,
  uninstall: `job-agent uninstall [--agents claude,codex,...] [--dry-run]

Removes what install added, the daily run too. Your workspace stays.`,
  where: `job-agent where

Prints the workspace folder: $JOB_AGENT_HOME when that is set, else this folder when it holds profile/ or portals.yml, else ~/job-agent.`,
  init: `job-agent init

Creates the workspace from the examples. A file that is there already is never overwritten.`,
  changed: `job-agent changed [--json]
job-agent changed --mark [cv | profile]

Lists the local profile files changed since their last upload to TrueInterview, with the tool that uploads each.
--mark records them as uploaded.`,
  scan: `job-agent scan [--company <name>] [--days <n>] [--all] [--json] [--dry-run]

Reads the public job boards of the companies in portals.yml and adds new postings that match its filters to data/pipeline.md.
  --company   only this company
  --days      only postings from the last n days
  --all       postings seen before as well
  --dry-run   show them and write nothing`,
  track: `job-agent track <command>: the local application tracker

  list [--status s] [--company c]
  find <text>
  add --company C --role R [--url U] [--status s] [--grade G] [--report path] [--next text] [--next-date d] [--notes text]
  set <id>… [--status s] [--grade G] [--url U] [--report path] [--next text] [--next-date d] [--date d] [--notes text]
  note <id> <text>
  due
  stats [--json]`,
  list: `job-agent list [<command>]: the local to-apply list

  list [--all]                          the open rows (--all: done and skipped too)
  add --company C --role R [--url U] [--by candidate|agent] [--note text] [--force]
  approve <id>… | approve --all         say yes to an agent's picks, or to every one waiting
  done <id>…                            applied to: they leave the list
  skip <id>… --kind K [--note text]     not applied to; K is sign_in, not_a_fit, required_question, closed or other
  skip --company C --role R [--url U] --kind K [--note text]    the same for a role that isn't on the list yet
  back <id>…                            put skipped rows back
  remove <id>…`,
  agent: `job-agent agent                               the agents it knows
job-agent agent <id> [--time 8:00am]          the setup steps for one, with the message a chat agent needs
job-agent agent <id> --message                only that message
job-agent agent <id> --message --local        the message that uses no TrueInterview account`,
  pdf: `job-agent pdf <file.md> [--out file.pdf] [--letter] [--html-only]

Makes a PDF of a CV or letter written in Markdown. Without a browser to print with, it leaves the HTML page.`,
  kb: `job-agent kb search <words...> [--limit n]      the files in knowledge/ and profile/ that hold them
job-agent kb index                              write knowledge/INDEX.md`,
  schedule: `job-agent schedule install [--agent claude|codex|gemini|copilot|opencode|cursor] [--time 9:00]
                           [--days daily|weekdays] [--max-minutes 120] [--dry-run]
job-agent schedule status
job-agent schedule run --now       run it once, right away
job-agent schedule remove [--dry-run]

Runs your job search once a day with your own agent, from this computer's scheduler.`,
  doctor: `job-agent doctor

Checks the setup and says what to fix. It changes nothing.`,
};
USAGE.setup = USAGE.init;

const [first, ...rest] = process.argv.slice(2);
const asking = first === 'help' || first === '--help' || first === '-h';
const cmd = asking ? rest[0] : first;

if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
  console.log(JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')).version);
} else if (USAGE[cmd] && (asking || rest.includes('--help') || rest.includes('-h'))) {
  console.log(USAGE[cmd]);
} else if (asking && COMMANDS[cmd]) {
  process.exit(spawnSync(process.execPath, [join(PKG_ROOT, 'scripts', COMMANDS[cmd]), '--help'], { stdio: 'inherit' }).status ?? 1);
} else if (cmd === 'where') {
  console.log(WORKSPACE);
} else if (COMMANDS[cmd]) {
  const { args, env } = WEB.has(cmd) ? throughProxy() : { args: [], env: process.env };
  const r = spawnSync(process.execPath, [...args, join(PKG_ROOT, 'scripts', COMMANDS[cmd]), ...(cmd === 'uninstall' ? ['uninstall'] : []), ...rest], { stdio: 'inherit', env });
  process.exit(r.status ?? 1);
} else {
  console.log(`job-agent <command>

  install   set up every agent here: skills, TrueInterview MCP, sign-in
  uninstall remove what install added
  where     print the workspace folder (${WORKSPACE})
  changed   local profile files not yet uploaded to TrueInterview
  init      create the workspace from the examples (never overwrites)
  scan      new postings at the companies in portals.yml
  check     is a posting still open: job-agent check <url>… (public ATS APIs only)
  discover  find a company's job board: job-agent discover "<Company>" [--write]
  track     the local application tracker (list, find, add, set, note, due, stats)
  list      the to-apply list (list, add, approve, done, skip, back, remove)
  agent     setup for one agent: Claude Code, Codex, Copilot, Cursor, Gemini, OpenCode, Muse, Manus, Grok, Qwen, WorkBuddy
  download  save the résumé file from a TrueInterview link in output/files, for a form
  facts     what a CV, letter or answer states that your own files don't: job-agent facts <draft>
  pdf       Markdown CV or letter → HTML + PDF
  kb        search or index knowledge/
  schedule  the daily run with your agent CLI (install, status, run, remove)
  doctor    check the setup

job-agent <command> --help says how one is used.`);
  process.exit(cmd ? 1 : 0);
}
