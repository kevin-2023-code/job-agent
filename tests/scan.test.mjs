import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';

const job = (id, title, place) => ({ id, title, location: { name: place }, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`, first_published: '2026-12-20T00:00:00Z' });
const board = { jobs: [job(1, 'Backend Engineer', 'Berlin'), job(2, 'Data Engineer', 'Remote - EMEA'), job(3, 'Backend Engineer', 'Paris'), job(4, 'Field Engineer', 'Entenhausen'), job(5, 'Cook', 'Berlin'), job(6, 'ML Engineer', 'München')] };
const fakeFetch = `data:text/javascript,globalThis.fetch=async()=>new Response(${encodeURIComponent(JSON.stringify(JSON.stringify(board)))},{headers:{"content-type":"application/json"}})`;

test('a scan: what matches and is new, what is known already, and the towns it cannot place', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-scan-'));
  mkdirSync(join(ws, 'data'));
  writeFileSync(join(ws, 'portals.yml'), 'filters:\n  title_include:\n    - engineer\n  locations:\n    - Germany\n    - Remote, Germany\ncompanies:\n  - { name: Acme, ats: greenhouse, board: acme }\n');
  // The Munich role is in the tracker, under the link it was shared by.
  writeFileSync(join(ws, 'data', 'applications.tsv'), 'id\tdate\tcompany\trole\tstatus\tscore\turl\tnotes\n1\t2026-12-21\tAcme\tML Engineer\tapplied\t\thttps://job-boards.greenhouse.io/acme/jobs/6?gh_src=x\t\n');
  const scan = (...args) => spawnSync(process.execPath, ['--import', fakeFetch, join(PKG_ROOT, 'scripts', 'scan.mjs'), ...args], { encoding: 'utf8', cwd: ws, env: { ...process.env, JOB_AGENT_HOME: ws } });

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
});
