import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';

const job = (id, title, place) => ({ id, title, location: { name: place }, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`, first_published: '2026-12-20T00:00:00Z' });
const answer = (body) => `data:text/javascript,globalThis.fetch=async()=>new Response(${encodeURIComponent(JSON.stringify(JSON.stringify(body)))},{headers:{"content-type":"application/json"}})`;
const board = { jobs: [job(1, 'Backend Engineer', 'Berlin'), job(2, 'Data Engineer', 'Remote - EMEA'), job(3, 'Backend Engineer', 'Paris'), job(4, 'Field Engineer', 'Entenhausen'), job(5, 'Cook', 'Berlin'), job(6, 'ML Engineer', 'München')] };
const run = (ws, body, ...args) => spawnSync(process.execPath, ['--import', answer(body), join(PKG_ROOT, 'scripts', 'scan.mjs'), ...args], { encoding: 'utf8', cwd: ws, env: { ...process.env, JOB_AGENT_HOME: ws } });

test('a scan: what matches and is new, what is known already, and the towns it cannot place', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-scan-'));
  mkdirSync(join(ws, 'data'));
  writeFileSync(join(ws, 'portals.yml'), 'filters:\n  title_include:\n    - engineer\n  locations:\n    - Germany\n    - Remote, Germany\ncompanies:\n  - { name: Acme, ats: greenhouse, board: acme }\n');
  // The Munich role is in the tracker, under the link it was shared by.
  writeFileSync(join(ws, 'data', 'applications.tsv'), 'id\tdate\tcompany\trole\tstatus\tscore\turl\tnotes\n1\t2026-12-21\tAcme\tML Engineer\tapplied\t\thttps://job-boards.greenhouse.io/acme/jobs/6?gh_src=x\t\n');
  const scan = (...args) => run(ws, board, ...args);

  const first = JSON.parse(scan('--json').stdout);
  assert.deepEqual(first.new.map((j) => j.location).sort(), ['Berlin', 'Remote - EMEA']);
  assert.deepEqual(first.unknown_places, [{ place: 'Entenhausen', postings: 1 }]);
  assert.equal(first.results[0].matched, 3);
  const pipeline = readFileSync(join(ws, 'data', 'pipeline.md'), 'utf8');
  assert.equal(pipeline.match(/^- \[ \] /gm).length, 2);

  const second = scan();
  assert.match(second.stdout, /0 new posting/);
  assert.match(second.stdout, /can't tell where they are: Entenhausen \(1\)\./);
  assert.equal(readFileSync(join(ws, 'data', 'pipeline.md'), 'utf8'), pipeline, 'nothing is listed twice');
  assert.doesNotMatch(second.stdout, /no place this script knows/);

  writeFileSync(join(ws, 'portals.yml'), 'filters:\n  locations:\n    - Germny\n    - France\ncompanies:\n  - { name: Acme, ats: greenhouse, board: acme }\n');
  assert.match(scan().stdout, /No posting and no place this script knows is called "Germny", as `locations`/);
  assert.deepEqual(JSON.parse(scan('--json').stdout).unknown_filters, ['Germny']);
});

test('a scan takes a watch list and a board as they come', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-scan-'));
  const watch = (companies) => writeFileSync(join(ws, 'portals.yml'), `filters:\n  max_age_days: 30\ncompanies:\n${companies}`);
  const old = { ...job(7, 'Old Role', 'Berlin'), first_published: '2025-01-01T00:00:00Z' };
  // A title can't close its link and open one of its own.
  const odd = { ...job(8, 'AI Engineer](https://evil.example/apply) [x', 'Berlin <b>'), first_published: '', absolute_url: 'https://boards.greenhouse.io/acme/jobs/8?a=(1)' };
  watch('  - { name: 1800, ats: greenhouse, board: acme }\n  - { ats: greenhouse, board: globex }\n  - { name: Initech, ats: workday, board: initech }\n');
  const { stdout, stderr, status } = run(ws, { jobs: [old, odd] });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^1800 +2 open +1 match +1 new   \(1 more, older than 30 days\)$/m);
  assert.match(stdout, /^globex +2 open/m);
  assert.match(stdout, /^Initech +ERROR unknown ats "workday"$/m);
  assert.match(readFileSync(join(ws, 'data', 'pipeline.md'), 'utf8'), /^- \[ \] \*\*1800\*\* — \[AI Engineer\)\(https:\/\/evil\.example\/apply\) \(x\]\(https:\/\/boards\.greenhouse\.io\/acme\/jobs\/8\?a=%281%29\) · Berlin ‹b›$/m);
  assert.match(run(ws, { jobs: [] }, '--company', 'globex').stdout, /Nothing listed at globex/);

  // A tracker saved as CSV is said to be unreadable, in a sentence.
  writeFileSync(join(ws, 'data', 'applications.tsv'), 'id,date,company\n1,2026-12-21,Acme\n');
  const broken = run(ws, { jobs: [old] });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /^\S*applications\.tsv can't be read: [^\n]+\n$/);
});
