import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addRow, readList, setSkip } from '../scripts/lib/apply-list.mjs';
import { namesPosting } from '../scripts/lib/liveness.mjs';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { likeness } from '../scripts/lib/same-job.mjs';
import { readTracker, wasSent } from '../scripts/lib/tracker.mjs';

const GH = 'https://boards.greenhouse.io/acme/jobs/111';
const sent = (o = {}) => ({ id: '12', date: '2026-11-02', company: 'Acme, Inc.', role: 'Sr. Backend Engineer', status: 'applied', url: GH, ...o });
const add = (rows, o) => addRow(rows, { company: 'Acme', role: 'Senior Backend Engineer', url: GH, date: '2026-12-23', ...o });

test('a posting applied to does not go back on the list, whatever the link looks like', () => {
  const shared = 'https://job-boards.greenhouse.io/acme/jobs/111?gh_src=linkedin';
  for (const by of ['agent', 'candidate']) {
    const rows = [];
    const r = add(rows, { by, url: shared, applications: [sent()] });
    assert.deepEqual([r.added, r.why, r.row.id, rows.length], [false, 'applied', '12', 0], by);
  }
  // With no link on one side, the company and the title say it.
  assert.equal(add([], { url: '', applications: [sent()] }).why, 'applied');
  assert.equal(add([], { applications: [sent({ url: '' })] }).why, 'applied');
  // Done on this list counts as well, without a tracker.
  const rows = [];
  const first = add(rows, {});
  first.row.state = 'done';
  assert.equal(add(rows, { by: 'agent', url: shared }).why, 'applied');
  // Only the candidate can apply twice, and only on purpose.
  assert.equal(add([], { by: 'agent', applications: [sent()], force: true }).why, 'applied');
  assert.equal(add([], { applications: [sent()], force: true }).added, true);
});

test('looked at, not applied to: a tracked evaluation is no reason to refuse', () => {
  for (const status of ['evaluated', 'skipped']) assert.equal(add([], { by: 'agent', applications: [sent({ status })] }).added, true, status);
});

test('the same title at the same company under another link: the agent looks first, the candidate is told', () => {
  const other = 'https://boards.greenhouse.io/acme/jobs/222';
  assert.equal(add([], { by: 'agent', url: other, applications: [sent()] }).why, 'twin');
  assert.equal(add([], { by: 'agent', url: other, applications: [sent()], force: true }).added, true);
  const own = add([], { url: other, applications: [sent()] });
  assert.equal(own.added, true);
  assert.equal(own.twin.id, '12');
  assert.equal(add([], { by: 'agent', role: 'Staff Backend Engineer', url: other, applications: [sent()] }).added, true, 'another role');
});

test('skipped: the agent does not pick it again, the candidate can', () => {
  const rows = [];
  const { row } = add(rows, { by: 'agent' });
  setSkip(row, 'not_a_fit', 'on-site only');
  assert.equal(add(rows, { by: 'agent', url: `${GH}?gh_src=x` }).why, 'skipped');
  const back = add(rows, { by: 'candidate' });
  assert.deepEqual([back.why, back.changed, row.state, row.approved, rows.length], ['put_back', true, 'open', 'yes', 1]);
});

test("the candidate adding a pick that waits for them is their approval", () => {
  const rows = [];
  const { row } = add(rows, { by: 'agent' });
  assert.equal(row.approved, 'no');
  assert.equal(add(rows, { by: 'agent' }).why, 'open');
  assert.equal(row.approved, 'no', "the agent adding it again isn't");
  const own = add(rows, { by: 'candidate' });
  assert.deepEqual([own.why, own.changed, row.approved], ['approved', true, 'yes']);
  assert.equal(add(rows, { by: 'candidate' }).why, 'open');
});

test('a yes to one role is never a yes to another', () => {
  const careers = 'https://acme.com/careers';
  const office = { company: 'Acme', role: 'Office Manager', by: 'agent' };
  const backend = { company: 'Acme', role: 'Backend Engineer' };
  for (const [theirs, own, what] of [
    [{ ...office, url: careers }, { ...backend, url: careers }, 'one careers page'],
    [{ ...office, url: `${careers}#office` }, { ...backend, url: `${careers}#backend` }, 'two places on it'],
    [{ ...backend, by: 'agent', company: 'Mercury' }, { ...backend, company: 'Mercury Systems' }, 'nearly one name'],
    [{ ...backend, by: 'agent', url: GH }, { ...backend, url: 'https://boards.greenhouse.io/acme/jobs/222' }, 'two postings'],
  ]) {
    const rows = [];
    add(rows, { url: '', ...theirs });
    assert.deepEqual([add(rows, { url: '', ...own }).added, rows[0].approved, rows.length], [true, 'no', 2], what);
    const skipped = [];
    setSkip(add(skipped, { url: '', ...theirs }).row, 'not_a_fit');
    assert.deepEqual([add(skipped, { url: '', ...own }).added, skipped[0].state], [true, 'skipped'], what);
  }
  // One application through a careers page doesn't shut out the company's other roles.
  assert.equal(add([], { ...backend, by: 'agent', url: careers, applications: [sent({ role: 'Office Manager', url: careers })] }).added, true);
  // The same title there is likely the same role: the candidate's own add says yes to it, an agent looks first.
  const rows = [];
  add(rows, { ...backend, by: 'agent', url: careers });
  assert.equal(add(rows, { ...backend, by: 'agent', url: careers }).why, 'open');
  assert.equal(add(rows, { ...backend, by: 'agent', url: 'https://other.example/jobs/9' }).why, 'twin');
  assert.equal(add(rows, { ...backend, url: '' }).why, 'approved');
  assert.equal(add([], { ...backend, by: 'agent', url: careers, applications: [sent({ role: 'Backend Engineer', url: careers })] }).why, 'twin');
  // --force adds another opening, and never one posting twice.
  assert.equal(add(rows, { ...backend, by: 'agent', url: careers, force: true }).added, true);
  const once = [];
  add(once, {});
  for (const by of ['agent', 'candidate']) assert.equal(add(once, { by, force: true }).why, 'open', by);
});

test('the link the candidate gives fills in one that was missing', () => {
  const rows = [];
  add(rows, { by: 'agent', url: '' });
  const own = add(rows, {});
  assert.deepEqual([own.why, rows.length, rows[0].url], ['approved', 1, GH]);
});

test('which links name one posting', () => {
  for (const url of [GH, 'https://acme.com/jobs/4123', 'https://acme.com/job/R0012345/apply', 'https://acme.com/careers?job=7', 'https://www.linkedin.com/jobs/view/3912345678', 'https://acme.com/#/jobs/4123', 'https://acme.com/o/6a0b1c2d-1234-4321-abcd-001122334455']) assert.equal(namesPosting(url), true, url);
  for (const url of ['https://acme.com/careers', 'https://acme.com/work-with-us', 'https://acme.com/careers/2026', 'https://acme.com/careers#backend', 'https://acme.com/careers?utm_source=x1', '']) assert.equal(namesPosting(url, 'Backend Engineer'), false, url);
  assert.equal(namesPosting('https://acme.com/careers/backend-engineer-berlin', 'Backend Engineer', 'Backend Engineer, Payments'), true);
  assert.equal(namesPosting('https://acme.com/careers/backend-engineer-berlin', 'Backend Engineer', 'Office Manager'), false);
  const at = (role, url) => ({ company: 'Acme', role, url });
  assert.equal(likeness(at('Backend Engineer', 'https://x.example/jobs?id=55&opening=123'), at('Backend Engineer', 'https://x.example/jobs?id=55&opening=124')), 'maybe', 'two openings on one page');
  assert.equal(likeness(at('A', 'https://x.example/v?job=1&clientkey=A1'), at('A', 'https://x.example/v?job=1&clientkey=B2')), 'maybe', 'two employers on one host');
  assert.equal(likeness(at('A', 'https://x.example/v?job=1&page=2&utm_id=7'), at('B', 'https://x.example/v?job=1&page=3')), 'same', 'how the list was read says nothing');
});

// The commands, in a workspace of their own. `boards` maps a board's address to its answer.
function workspace({ tracker = '', portals = '', boards = {} } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'ja-list-'));
  mkdirSync(join(home, 'data'));
  mkdirSync(join(home, 'profile'));
  if (tracker) writeFileSync(join(home, 'data', 'applications.tsv'), tracker);
  if (portals) writeFileSync(join(home, 'portals.yml'), portals);
  const mock = join(home, 'fetch.cjs');
  writeFileSync(mock, `const boards = ${JSON.stringify(boards)};\nglobalThis.fetch = async (url) => (boards[url] ? new Response(JSON.stringify(boards[url])) : new Response('{}', { status: 404 }));\n`);
  const run = (...args) => spawnSync(process.execPath, ['-r', mock, join(PKG_ROOT, 'scripts', args[0]), ...args.slice(1)], { env: { ...process.env, JOB_AGENT_HOME: home }, encoding: 'utf8' });
  return { home, run, read: (...p) => readFileSync(join(home, ...p), 'utf8') };
}
const TSV = (rows) => ['id\tdate\tcompany\trole\tstatus\tgrade\turl\treport\tnext\tnext_date\tnotes', ...rows.map((r) => r.join('\t'))].join('\n') + '\n';

test('job-agent list add and track add say what is on file already', () => {
  const ws = workspace({ tracker: TSV([['12', '2026-11-02', 'Acme, Inc.', 'Sr. Backend Engineer', 'applied', 'B', GH, '', '', '', '']]) });
  const job = ['--company', 'Acme', '--role', 'Senior Backend Engineer', '--url', `${GH}?gh_src=x`];
  const again = ws.run('apply-list.mjs', 'add', ...job, '--by', 'agent');
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /Not added: an application for this posting went in already: Acme, Inc\. — Sr\. Backend Engineer, applied 2026-11-02 \(tracker #12, applied\)\.$/m);
  assert.match(ws.run('apply-list.mjs', 'list').stdout, /0 ready/);
  const other = ws.run('apply-list.mjs', 'add', '--company', 'Acme', '--role', 'Senior Backend Engineer', '--url', 'https://boards.greenhouse.io/acme/jobs/222');
  assert.match(other.stdout, /Added #1\nThis title at this company was applied to before: .*Check it is a different opening before applying\./);
  const track = ws.run('track.mjs', 'add', ...job, '--status', 'applied');
  assert.equal(track.status, 2);
  assert.match(track.stderr, /Already tracked as #12/);
});

test('a table edited by hand: a status in capitals, a column of their own, a file saved as CSV', () => {
  const [head, row] = TSV([['12', '2026-11-02', '"Acme, Inc."', 'Backend Engineer', 'Applied', '', GH, '', '', '', '']]).split('\n');
  const ws = workspace({ tracker: `${head}\tsalary\n${row}\t180k\n` });
  const file = join(ws.home, 'data', 'applications.tsv');
  assert.deepEqual(readTracker(file).map((r) => [r.company, wasSent(r), r.salary]), [['Acme, Inc.', true, '180k']]);
  assert.match(ws.run('apply-list.mjs', 'add', '--company', 'Acme', '--role', 'Backend Engineer', '--url', GH, '--by', 'agent').stdout, /Not added: an application/);
  assert.equal(ws.run('track.mjs', 'note', '12', 'called back').status, 0);
  assert.match(ws.read('data', 'applications.tsv'), /\tsalary\n12\t.*\t180k\n$/);

  const csv = 'id,date,company,role,status\n12,2026-11-02,Acme,Backend Engineer,applied\n';
  for (const [name, script, args] of [['applications.tsv', 'track.mjs', ['add', '--company', 'B', '--role', 'C']], ['apply-list.tsv', 'apply-list.mjs', ['add', '--company', 'B', '--role', 'C']]]) {
    writeFileSync(join(ws.home, 'data', name), csv);
    const r = ws.run(script, ...args);
    assert.equal(r.status, 1, name);
    assert.match(r.stderr, /can't be read: its first line has no column "id".*Nothing was changed/);
    assert.doesNotMatch(r.stderr, /\n\s+at /, 'a sentence, not a stack trace');
    assert.equal(ws.read('data', name), csv, 'left as it was');
  }
  assert.throws(() => readList(join(ws.home, 'data', 'apply-list.tsv')), /can't be read/);
});

test('job-agent scan: tracked, listed and filtered-out roles are not new; the rest is, once', () => {
  const posting = (id, title, place) => ({ id, title, location: { name: place }, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}` });
  const ws = workspace({
    tracker: TSV([['1', '2026-11-02', 'Acme', 'Backend Engineer', 'applied', '', 'https://job-boards.greenhouse.io/acme/jobs/1?utm_source=x', '', '', '', '']]),
    portals: 'filters:\n  title_include: [engineer, AI]\n  locations: [remote, US]\ncompanies:\n  - { name: Acme, ats: greenhouse, board: acme }\n  - { name: Globex, ats: greenhouse, board: globex }\n  - { name: Gone, ats: lever, board: gone }\n  - { name: Broken, ats: greenhouse }\n',
    boards: {
      'https://boards-api.greenhouse.io/v1/boards/acme/jobs': { jobs: [
        posting(1, 'Backend Engineer', 'Remote'), posting(2, 'Data Engineer', 'Austin, TX'), posting(3, 'ML Engineer', 'Work from Home'),
        posting(4, 'Retail Lead', 'Remote'), posting(5, 'Platform Engineer', 'Berlin, Germany'), posting(6, 'Search Engineer', 'Remote'),
      ] },
      'https://boards-api.greenhouse.io/v1/boards/globex/jobs': { jobs: [] },
    },
  });
  assert.equal(ws.run('apply-list.mjs', 'add', '--company', 'Acme', '--role', 'Search Engineer', '--url', 'https://boards.greenhouse.io/acme/jobs/6?gh_src=y').status, 0);
  const first = ws.run('scan.mjs');
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /^Acme +6 open +4 match +2 new$/m);
  assert.match(first.stdout, /Gone +ERROR board not found/);
  assert.match(first.stdout, /Broken +ERROR no board name/);
  assert.match(first.stdout, /Nothing listed at Globex\. Not hiring, or moved/);
  const list = ws.read('data', 'pipeline.md');
  assert.match(list, /Data Engineer/);
  assert.match(list, /ML Engineer/);
  assert.doesNotMatch(list, /Backend Engineer|Retail|Platform|Search/);
  assert.match(ws.run('scan.mjs').stdout, /0 new posting/);
});
