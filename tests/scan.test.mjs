import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

test('a scan says which boards it did not read, and why', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-scan-'));
  const watch = (...ats) => writeFileSync(join(ws, 'portals.yml'), `filters:\n  title_include: [engineer]\ncompanies:\n${ats.map((a) => `  - { name: ${a}, ats: ${a}, board: acme }\n`).join('')}`);
  // Workable never answers, Lever can't be reached, SmartRecruiters has more than is read.
  const mock = `const later=globalThis.setTimeout;AbortSignal.timeout=()=>{const c=new AbortController();later(()=>c.abort(new DOMException("late","TimeoutError")),20);return c.signal};globalThis.setTimeout=(f)=>later(f,1);
    globalThis.fetch=async(url,{signal})=>{if(url.includes("workable"))return new Promise((_,no)=>signal.addEventListener("abort",()=>no(signal.reason)));if(url.includes("lever"))throw new TypeError("fetch failed",{cause:{code:"ENOTFOUND"}});
    return new Response(JSON.stringify({totalFound:9000,content:Array.from({length:100},(_,i)=>({id:url.length+"-"+url.split("offset=")[1]+"-"+i,name:i?"Cook":"Engineer",location:{}}))}))}`;
  const scan = (...args) => spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(mock)}`, join(PKG_ROOT, 'scripts', 'scan.mjs'), ...args], { encoding: 'utf8', cwd: ws, env: { ...process.env, JOB_AGENT_HOME: ws } });
  watch('workable', 'lever', 'smartrecruiters');
  const { stdout, stderr } = scan('--dry-run');
  assert.match(stdout, /^smartrecruiters +5000 open +50 match +50 new   \(4000 more postings not read\)$/m, stderr);
  assert.match(stdout, /^workable +ERROR no answer within 30s from apply\.workable\.com$/m);
  assert.match(stdout, /Not reached: api\.lever\.co\. An agent in the cloud/, 'a slow vendor needs no network setting');
  watch('workable');
  assert.match(scan().stdout, /Not reached: apply\.workable\.com\. An agent in the cloud/, 'but when nobody answers it may');
});

test('a filter written without its brackets is a list of one, and a title filter splits at its commas', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-scan-'));
  const found = (filters) => {
    writeFileSync(join(ws, 'portals.yml'), `filters:\n${filters}companies:\n  - { name: Acme, ats: greenhouse, board: acme }\n`);
    const { stdout, stderr } = run(ws, board, '--json', '--dry-run');
    assert.equal(stderr, '');
    return JSON.parse(stdout).new.map((j) => `${j.title}, ${j.location}`).sort();
  };
  assert.deepEqual(found('  locations: Germany\n'), ['Backend Engineer, Berlin', 'Cook, Berlin', 'Data Engineer, Remote - EMEA', 'ML Engineer, München']);
  assert.deepEqual(found('  locations: Berlin, Germany\n  title_exclude: cook\n'), ['Backend Engineer, Berlin'], 'one place');
  assert.deepEqual(found('  title_include: data, ML engineer\n'), ['Data Engineer, Remote - EMEA', 'ML Engineer, München']);
});

test('two scans at once list a posting once, and what cannot be saved is shown and said', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-scan-'));
  writeFileSync(join(ws, 'portals.yml'), 'filters:\n  title_include: [engineer]\ncompanies:\n  - { name: Acme, ats: greenhouse, board: acme }\n');
  const start = () => new Promise((done) => {
    let out = '';
    const p = spawn(process.execPath, ['--import', answer(board), join(PKG_ROOT, 'scripts', 'scan.mjs')], { cwd: ws, env: { ...process.env, JOB_AGENT_HOME: ws } });
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => done(Number(/^(\d+) new posting/m.exec(out)?.[1])));
  });
  const counts = await Promise.all([start(), start(), start()]);
  const listed = () => readFileSync(join(ws, 'data', 'pipeline.md'), 'utf8').match(/^- \[ \] /gm).length;
  assert.deepEqual([listed(), counts.reduce((a, b) => a + b)], [5, 5]);
  // The history can't be read: nothing is written over it, and the postings are on the screen.
  writeFileSync(join(ws, 'data', 'seen.json'), '{ broken');
  const { stdout, stderr, status } = run(ws, board);
  assert.deepEqual([status, listed()], [1, 5]);
  assert.match(`${stdout}${stderr}`, /seen\.json/);
  if (process.platform === 'win32' || process.getuid?.() === 0) return; // an administrator may write everywhere
  writeFileSync(join(ws, 'data', 'seen.json'), '[]');
  chmodSync(join(ws, 'data'), 0o500);
  const kept = run(ws, board);
  chmodSync(join(ws, 'data'), 0o700);
  assert.equal(kept.status, 1);
  assert.match(kept.stdout, /5 new posting/);
  assert.match(kept.stderr, /^Not saved: /m);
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
