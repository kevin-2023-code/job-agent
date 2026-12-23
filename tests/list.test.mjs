import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addRow, setSkip } from '../scripts/lib/apply-list.mjs';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';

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
