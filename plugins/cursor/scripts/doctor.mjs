#!/usr/bin/env node
// Check that job-agent is ready to use.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pkg, PATHS, WORKSPACE, readYaml } from './lib/paths.mjs';
import { exampleContacts, exampleValues, isExample, ownStories } from './lib/example.mjs';
import { hhmm, localStamp } from './lib/schedule.mjs';

let problems = 0;
const ok = (m) => console.log(`  ok    ${m}`);
const warn = (m) => console.log(`  warn  ${m}`);
const bad = (m) => { problems++; console.log(`  fix   ${m}`); };

console.log('job-agent doctor\n');

const [major] = process.versions.node.split('.').map(Number);
major >= 18 ? ok(`Node ${process.versions.node}`) : bad(`Node ${process.versions.node}: needs 18 or newer`);
ok(`workspace ${WORKSPACE}`);

const profile = existsSync(PATHS.profile) ? readYaml(PATHS.profile) : null;
if (!profile) warn('no local profile/profile.yml (fine when TrueInterview is connected; else run `job-agent init`)');
else {
  const text = readFileSync(PATHS.profile, 'utf8');
  if (isExample(text)) warn('profile/profile.yml still holds the example person: ask your agent to "set me up"');
  else {
    ok(`profile for ${profile.name ?? '(no name)'}`);
    const left = exampleContacts(text);
    if (left.length) bad(`profile/profile.yml still has the example person's ${left.join(', ')}: put in your own, or leave it empty`);
    const same = exampleValues(profile);
    if (same.length > 1) warn(`profile/profile.yml says the same as the example for ${same.join(', ')}: applications use these, so check they are yours`);
  }
  if (!profile.targets?.roles?.length) warn('no targets.roles in profile.yml');
  if (!profile.work_authorization?.status) warn('work_authorization.status is empty: forms always ask');
}

if (!existsSync(PATHS.cv)) warn('no local profile/cv.md (fine when your résumé is on TrueInterview)');
else {
  const cv = readFileSync(PATHS.cv, 'utf8');
  const left = exampleContacts(cv);
  if (isExample(cv)) warn('profile/cv.md is still the example CV');
  else if (left.length) bad(`profile/cv.md still has the example person's ${left.join(', ')}: every CV made from it would too`);
  else ok('profile/cv.md');
}

const stories = existsSync(PATHS.stories) ? readFileSync(PATHS.stories, 'utf8') : '';
if (!stories) warn('profile/stories.md missing: behavioral prep will be thinner');
else if (ownStories(stories).length < stories.replace(/\r\n/g, '\n').length) warn("profile/stories.md still has the example person's stories: delete them, so none is told as yours");
else ok('profile/stories.md');

const portals = readYaml(PATHS.portals);
if (!portals) warn('portals.yml missing: scanning is off until you add companies');
else ok(`portals.yml: ${(portals.companies ?? []).length} companies`);

const kb = existsSync(PATHS.knowledge) ? readdirSync(PATHS.knowledge).filter((f) => !f.startsWith('.') && f !== 'README.md' && f !== 'INDEX.md') : [];
kb.length ? ok(`knowledge/: ${kb.length} item(s)`) : warn('knowledge/ is empty: interview notes and research make every answer better');

existsSync(PATHS.tracker) ? ok('data/applications.tsv') : warn('no tracker yet: created on first `job-agent track add` (not needed when TrueInterview is connected)');

const chrome = ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].some((k) => process.env[k] && (
  existsSync(`${process.env[k]}\\Google\\Chrome\\Application\\chrome.exe`) || existsSync(`${process.env[k]}\\Microsoft\\Edge\\Application\\msedge.exe`)))
  || ['/Applications/Google Chrome.app', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].some(existsSync)
  || existsSync(pkg('node_modules', 'playwright')) || Boolean(process.env.CHROME_PATH);
chrome ? ok('PDF backend found') : warn('no Chrome/Edge/Playwright found: `job-agent pdf` will only write HTML');

const scheduleFile = join(homedir(), '.job-agent', 'schedule.json');
if (existsSync(scheduleFile)) {
  try {
    const s = JSON.parse(readFileSync(scheduleFile, 'utf8'));
    const last = s.lastRun ? `; last run ${localStamp(s.lastRun.started)}${s.lastRun.exitCode === 0 ? '' : ` ended with code ${s.lastRun.exitCode}`}` : '; no run yet';
    ok(`daily run ${s.days === 'weekdays' ? 'on weekdays' : 'every day'} at ${hhmm(s.time)} with ${s.agent} (${s.mechanism})${last}`);
  } catch { warn('~/.job-agent/schedule.json is unreadable: run `job-agent schedule install` again'); }
} else warn('no daily run on this machine (optional): `job-agent schedule install --time 9:00`, or your agent\'s own scheduled tasks');

console.log("\nTrueInterview: these scripts can't see your agent's MCP connection; ask your agent to call get_account.");
console.log(problems ? `\n${problems} thing(s) to fix.` : '\nReady.');
process.exit(problems ? 1 : 0);
