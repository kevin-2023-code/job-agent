import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { addRow, readList, setSkip } from '../scripts/lib/apply-list.mjs';
import { namesPosting } from '../scripts/lib/liveness.mjs';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { likeness } from '../scripts/lib/same-job.mjs';
import { readTracker, stats, statusOf, wasSent } from '../scripts/lib/tracker.mjs';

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

test('one link and two titles: a posting is itself, a page of many asks or lists them apart', () => {
  const at = (role, url) => ({ company: 'Acme', role, url });
  const [is, same, other] = ['Senior Backend Engineer', 'Senior Backend Engineer, Payments (Remote)', 'Office Manager'];
  for (const [url, more, another] of [
    // a job system's own link to one posting
    ['https://acme.bamboohr.com/careers/27', 'same', 'same'], ['https://jobs.jobvite.com/acme/job/oLqMifwH', 'same', 'same'], ['https://acme.com/jobs?jobId=7', 'same', 'same'],
    ['https://acme.wd1.myworkdayjobs.com/en-US/Acme_Careers/job/Berlin/Backend-Engineer_JR-1234', 'same', 'same'],
    // one posting's page, or a page that lists them: the title decides, and when it says nothing they are asked
    ['https://acme.com/jobs/4123', 'same', 'maybe'], ['https://acme.notion.site/Open-Roles-3f2a9c8e7b6d4f1a8c2e5d6b7a8c9d0e', 'same', 'maybe'], ['https://news.ycombinator.com/item?id=38490811', 'same', 'maybe'],
    ['https://acme.com/careers/swe-payments', 'maybe', 'maybe'], ['https://acme.com/jobs/14/apply', 'maybe', 'maybe'],
    // a page that lists them
    ['https://acme.com/careers', 'maybe', ''], ['https://acme.com/en/open-positions/', 'maybe', ''], ['https://acme.com', 'maybe', ''], ['https://jobs.lever.co/acme', 'maybe', ''],
    ['https://acme.wd12.myworkdayjobs.com/External_Career_Site', 'maybe', ''],
  ]) assert.deepEqual([likeness(at(is, url), at(same, url)), likeness(at(is, url), at(other, url))], [more, another], url);

  // A role applied to does not come back under a longer title; a yes to one role on a page is no yes to another.
  const slug = 'https://acme.com/careers/swe-payments';
  assert.equal(add([], { by: 'agent', role: same, url: slug, applications: [sent({ url: slug })] }).why, 'twin');
  const page = 'https://acme.notion.site/Open-Roles-3f2a9c8e7b6d4f1a8c2e5d6b7a8c9d0e';
  const rows = [];
  add(rows, { by: 'agent', role: other, url: page });
  const own = add(rows, { role: is, url: page });
  assert.deepEqual([own.added, own.twin.role, rows[0].approved], [true, other, 'no']);
  // Two rows it could be: the one with its link, not the first with its title.
  const two = [];
  add(two, { by: 'agent', url: '' });
  add(two, { by: 'agent', force: true, url: 'https://acme.com/jobs/4123' });
  assert.equal(two.length, 2);
  assert.equal(add(two, { url: 'https://acme.com/jobs/4123' }).row.id, '2');
  assert.deepEqual(two.map((r) => [r.url, r.approved]), [['', 'no'], ['https://acme.com/jobs/4123', 'yes']]);
});

test('a status typed by hand counts as what it says, and an unknown one as applied', () => {
  for (const [typed, is] of Object.entries({
    interviewing: 'interview', 'phone screen': 'screen', 'offer accepted': 'offer', 'rejected (email)': 'rejected', hired: 'offer', 'in process': 'applied', 'no reply': 'ghosted', '面试中': 'interview', '已拒': 'rejected', '已投递': 'applied',
    '': 'evaluated', saved: 'evaluated', 'to apply': 'evaluated', 'not applied yet': 'evaluated', '待投递': 'evaluated', 'not interested': 'skipped', '不投了': 'skipped', ghosted: 'ghosted',
    // The word that says it went in decides, whatever stands beside it, and "not applied" is no "applied".
    'passed phone screen': 'screen', 'passed first round': 'interview', 'online assessment passed': 'screen', 'applied - recruiter interested': 'screen', 'applied (saved pdf)': 'applied', 'applied, wish me luck': 'applied', 'applied, todo: follow up': 'applied', 'saved - applied 12/3': 'applied',
    "haven't applied yet": 'evaluated', 'to be submitted': 'evaluated', 'apply by Friday': 'evaluated', 'easy apply': 'applied', 'saved (on-site only)': 'evaluated', 'skipped (on-site only)': 'skipped', 'no offer': 'rejected', 'offer declined': 'offer', 'not interested after phone screen': 'withdrawn',
    'interview → rejected': 'rejected', 'passed on it': 'skipped', 'via recruiter': 'applied', '-': 'evaluated', '还没投': 'evaluated', '不想投了': 'skipped', '已投，等回复': 'applied', '已投递 未回复': 'ghosted', '一面通过': 'interview', '挂了': 'rejected',
  })) assert.equal(statusOf({ status: typed }), is, typed);
  assert.equal(add([], { by: 'agent', applications: [sent({ status: 'phone screen' })] }).why, 'applied');
  const s = stats([sent({ status: 'interviewing', grade: 'B' }), sent({ status: 'applied', grade: 'B' }), sent({ status: 'saved' })]);
  assert.deepEqual([s.applied, s.advance_rate, s.by_grade.B], [2, 0.5, { applied: 2, advanced: 1 }]);
});

test('a full waiting list keeps nobody from setting a role aside', () => {
  const rows = [];
  for (let i = 0; i < 40; i++) add(rows, { by: 'agent', role: `Role ${i}`, url: `https://acme.com/jobs/${1000 + i}` });
  assert.throws(() => add(rows, { by: 'agent', role: 'One more', url: 'https://acme.com/jobs/2000' }), /40 picks are already waiting/);
  assert.equal(add(rows, { by: 'agent', role: 'One more', url: 'https://acme.com/jobs/2000', setAside: true }).added, true);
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

test('what a spreadsheet makes of a table is read, or refused, and never lost', () => {
  const ws = workspace();
  const file = join(ws.home, 'data', 'applications.tsv');
  const head = 'id\tdate\tcompany\trole\tstatus\tgrade\turl\treport\tnext\tnext_date\tnotes';
  const row = (id, o = {}) => { const r = { date: '2026-11-02', company: 'Acme', role: `Role ${id}`, status: 'applied', next_date: '', notes: '', ...o }; return [id, r.date, r.company, r.role, r.status, '', '', '', '', r.next_date, r.notes].join('\t'); };
  const note = () => { const r = ws.run('track.mjs', 'note', '1', 'called'); return [r.status, r.stderr]; };
  // Old Mac line ends, a note with a line break, a value beside the last column, a quote of their own.
  writeFileSync(file, [head, row(1, { notes: '"Said ""yes"",\ncall back"' }), `${row(2)}\t180k base`, row(3, { notes: '"We loved it' }), row(4, { notes: 'Best"' })].join('\r') + '\r');
  assert.deepEqual(note(), [0, '']);
  assert.deepEqual(readTracker(file).map((r) => [r.id, r.notes.replace(/\| \S+/, '|'), r['column 12'] ?? '']), [['1', 'Said "yes", call back | called', ''], ['2', '', '180k base'], ['3', '"We loved it', ''], ['4', 'Best"', '']]);
  // Excel's "Unicode Text"; another code page is refused, as it can't be told which.
  writeFileSync(file, `\ufeff${head}\r\n${row(1, { company: 'Zürcher' })}\r\n`, 'utf16le');
  assert.deepEqual(note(), [0, '']);
  assert.match(readFileSync(file, 'utf8'), /\tZürcher\t/);
  const latin = Buffer.from(`${head}\r\n${row(1, { company: 'Zürcher' })}\r\n`, 'latin1');
  writeFileSync(file, latin);
  const [status, said] = note();
  assert.equal(status, 1);
  assert.match(said, /can't be read: it isn't UTF-8.*Nothing was changed/);
  assert.deepEqual(readFileSync(file), latin);
  // Dates in the spreadsheet's own form: the others in the table say which number is the month.
  const dates = (...list) => { writeFileSync(file, [head, ...list.map((d, i) => row(i + 1, { next_date: d }))].join('\n')); return readTracker(file).map((r) => r.next_date); };
  assert.deepEqual(dates('10.01.2027', '2027/1/10', '2027-01-10', ''), ['2027-01-10', '2027-01-10', '2027-01-10', '']);
  assert.deepEqual(dates('1/10/2027', '1/25/2027'), ['2027-01-10', '2027-01-25']);
  assert.deepEqual(dates('10/01/2027', '25/01/2027'), ['2027-01-10', '2027-01-25']);
  assert.deepEqual(dates('1/10/2027', 'next week'), ['1/10/2027', 'next week']);
  assert.match(ws.run('track.mjs', 'due').stdout, /"1\/10\/2027" can be read two ways/);
  assert.deepEqual(dates('10.01.2100'), ['2100-01-10']);
  assert.match(ws.run('track.mjs', 'due').stdout, /^\(none\)$/m);
  assert.match(ws.run('track.mjs', 'set', '1', '--next-date', 'tomorrow').stderr, /^Not a date: tomorrow [^\n]*\n$/);
});

test('commands that run at the same moment lose nothing', async () => {
  const ws = workspace({ tracker: TSV(Array.from({ length: 60 }, (_, i) => [`${i + 1}`, '2026-11-02', `Co ${i}`, 'Engineer', 'applied', '', '', '', '', '', ''])) });
  const start = (...args) => new Promise((done) => { spawn(process.execPath, [join(PKG_ROOT, 'scripts', args[0]), ...args.slice(1)], { env: { ...process.env, JOB_AGENT_HOME: ws.home }, stdio: 'ignore' }).on('close', done); });
  const codes = await Promise.all(Array.from({ length: 6 }, (_, i) => [
    start('track.mjs', 'add', '--company', `New ${i}`, '--role', 'Engineer', '--status', 'applied'), start('apply-list.mjs', 'add', '--company', `Other ${i}`, '--role', 'Engineer', '--by', 'agent'),
  ]).flat());
  assert.deepEqual(codes, Array(12).fill(0));
  const tracker = readTracker(join(ws.home, 'data', 'applications.tsv'));
  assert.deepEqual([tracker.length, new Set(tracker.map((r) => r.id)).size, readList(join(ws.home, 'data', 'apply-list.tsv')).length], [66, 66, 6]);
  assert.deepEqual(readdirSync(join(ws.home, 'data')).sort(), ['applications.tsv', 'apply-list.tsv'], 'nothing is left lying about');
});

test('what a killed command left behind holds nobody up, and what a living one holds is waited for', async () => {
  const ws = workspace({ tracker: TSV([['1', '2026-11-02', 'Acme', 'Engineer', 'applied', '', '', '', '', '', '']]) });
  const [file, lock] = [join(ws.home, 'data', 'applications.tsv'), join(ws.home, 'data', 'applications.tsv.lock')];
  const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).stdout.trim();
  writeFileSync(lock, `${gone} ${hostname()} x`);
  // Several at once find it, and none of them clears away the lock another has just taken.
  const start = (...args) => new Promise((done) => { spawn(process.execPath, [join(PKG_ROOT, 'scripts', 'track.mjs'), ...args], { env: { ...process.env, JOB_AGENT_HOME: ws.home }, stdio: 'ignore' }).on('close', done); });
  assert.deepEqual(await Promise.all(Array.from({ length: 6 }, (_, i) => start('add', '--company', `Co ${i}`, '--role', 'Engineer'))), Array(6).fill(0));
  assert.deepEqual([readTracker(file).length, readdirSync(join(ws.home, 'data'))], [7, ['applications.tsv']]);
  // A lock is its command's as long as that one runs, or may run on another computer: a second command gives up and says which file it is.
  const code = `import { hold, writeWhole } from ${JSON.stringify(pathToFileURL(join(PKG_ROOT, 'scripts', 'lib', 'files.mjs')).href)}; import { writeFileSync } from 'node:fs';`;
  const lib = (then) => spawnSync(process.execPath, ['--input-type=module', '-e', `${code} const file = ${JSON.stringify(file)}; try { ${then} } catch (e) { console.log(e.message); }`], { encoding: 'utf8' }).stdout.trim();
  const before = readFileSync(file, 'utf8');
  for (const owner of [`${process.pid} ${hostname()} x`, '1 another-computer x', '']) {
    writeFileSync(lock, owner);
    const said = lib('hold(file, { waitMs: 150, leftMs: 600 }); writeWhole(file, "mine");');
    assert.match(said, /is in use by another command\. Nothing was changed: try again\. If no other one is running, delete .*applications\.tsv\.lock\.$/, owner);
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(lock, 'utf8')], [before, owner]);
  }
  assert.equal(lib('hold(file, { waitMs: 3000, leftMs: 100 }); console.log("held");'), 'held', 'nobody touched it for longer than any command takes');
  assert.equal(existsSync(lock), false);
  // One that stood still for so long that its lock was given to another neither writes nor takes the other's away.
  assert.match(lib('hold(file); writeFileSync(`${file}.lock`, "2 other x"); writeWhole(file, "mine");'), /was changed by another command while this one stood still\. Nothing was written: try again\.$/);
  assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(lock, 'utf8')], [before, '2 other x']);
});

test('a table kept elsewhere stays a link, and a private one private', { skip: process.platform === 'win32' }, () => {
  const ws = workspace();
  const real = join(ws.home, 'kept.tsv');
  writeFileSync(real, TSV([['1', '2026-11-02', 'Acme', 'Engineer', 'applied', '', '', '', '', '', '']]));
  chmodSync(real, 0o600);
  symlinkSync(real, join(ws.home, 'data', 'applications.tsv'));
  assert.equal(ws.run('track.mjs', 'note', '1', 'called').status, 0);
  assert.ok(lstatSync(join(ws.home, 'data', 'applications.tsv')).isSymbolicLink());
  assert.match(readFileSync(real, 'utf8'), /called/);
  assert.equal(statSync(real).mode & 0o777, 0o600);
  chmodSync(real, 0o664);
  assert.equal(ws.run('track.mjs', 'note', '1', 'called again').status, 0);
  assert.equal(statSync(real).mode & 0o777, 0o664, 'one shared with a group stays shared');
  if (process.getuid?.() === 0) return; // the administrator writes to a read-only file as well
  chmodSync(real, 0o444);
  const r = ws.run('track.mjs', 'note', '1', 'x');
  assert.deepEqual([r.status, r.stderr], [1, `${join(ws.home, 'data', 'applications.tsv')} is read-only. Nothing was changed.\n`]);
});

test('a row typed or copied by hand gets a number of its own, and a command changes the row it names', () => {
  const ws = workspace({ tracker: TSV([['1', '2026-11-02', 'Acme', 'Engineer', 'applied'], ['', '2026-11-03', 'Globex', 'Engineer', 'applied'], ['1', '2026-11-04', 'Initech', 'Engineer', 'applied'], ['7', '2026-11-05', 'Umbrella', 'Engineer', 'applied']]) });
  const file = join(ws.home, 'data', 'applications.tsv');
  const rows = () => readTracker(file).map((r) => `${r.id} ${r.company} ${r.status}`);
  assert.deepEqual(rows(), ['1 Acme applied', '8 Globex applied', '9 Initech applied', '7 Umbrella applied']);
  assert.match(ws.run('track.mjs', 'set', '9', '--status', 'interview').stdout, /#9 .*Initech/);
  assert.deepEqual(rows(), ['1 Acme applied', '8 Globex applied', '9 Initech interview', '7 Umbrella applied']);
  assert.match(ws.read('data', 'applications.tsv'), /^8\t2026-11-03\tGlobex\t/m, 'and keeps it from then on');
});

test('an option nobody knows, or several rows at once: all of it is done, or nothing', () => {
  const ws = workspace({ tracker: TSV([1, 2, 3].map((i) => [`${i}`, '2026-11-02', `Co ${i}`, 'Engineer', 'applied', '', '', '', '', '', ''])) });
  const [track, list] = [(...args) => ws.run('track.mjs', ...args), (...args) => ws.run('apply-list.mjs', ...args)];
  const statuses = () => readTracker(join(ws.home, 'data', 'applications.tsv')).map((r) => r.status);
  for (const [args, said] of [
    [['set', '1', '--state', 'offer'], /^There is no option --state here\. Options: --status, .*Nothing was changed\.$/m], [['set', '1', '--status'], /^--status needs a value\. Nothing was changed\.$/m],
    [['set', '1', '9', '--status', 'offer'], /^No row #9\. Nothing was changed\./m], [['set', '--status', 'offer'], /^set needs a row's number\./m], [['set', '1'], /^What should change\? Options: --status/m],
    [['add', '--company', 'Acme', 'Labs', '--role', 'Engineer'], /^"Labs" belongs to no option: put quotes around a value with spaces\. Nothing was changed\.$/m],
  ]) {
    const r = track(...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, said);
  }
  assert.deepEqual(statuses(), ['applied', 'applied', 'applied']);
  assert.equal(track('set', '1,#3', '--status=rejected', '--note', 'by email').status, 0);
  assert.deepEqual([statuses(), readTracker(join(ws.home, 'data', 'applications.tsv')).map((r) => r.notes)], [['rejected', 'applied', 'rejected'], ['by email', '', 'by email']]);
  assert.match(track('--status', 'rejected').stdout, /Co 1[^]*Co 3/, 'no verb: the list');

  for (const n of [1, 2, 3]) list('add', '--company', `New ${n}`, '--role', 'Engineer', '--by', 'agent', '--notes', `pick ${n}`);
  assert.match(list().stdout, /New 1 — Engineer.*waiting for approval/);
  assert.match(list('approve', '1', '4').stderr, /^No row #4\. Nothing was changed\./m);
  assert.match(list('approve', '--all', '1').stderr, /^approve takes numbers, or --all for every pick that waits: not both\. Nothing was approved\.$/m);
  assert.match(list('done', '1', '--status', 'x').stderr, /^There is no option --status here\. Nothing was changed\.$/m);
  assert.deepEqual(readList(join(ws.home, 'data', 'apply-list.tsv')).map((r) => [r.approved, r.state, r.note]), [['no', 'open', 'pick 1'], ['no', 'open', 'pick 2'], ['no', 'open', 'pick 3']]);
  assert.match(list('approve', '1', '2').stdout, /^Approved #1, #2$/m);
  assert.match(list('done', '1', '2').stdout, /^#1, #2 done$/m);
  assert.doesNotMatch(list().stdout, /New 1/);
  assert.match(list('--all').stdout, /New 1/, 'no verb: the list');
  assert.match(list('remove', '1', '3').stdout, /^Removed #1, #3$/m);
  assert.match(list('approve', '--all').stdout, /^Approved none: no pick is waiting$/m);
});

test('job-agent list: a role set aside in one step, a row typed by hand, one link and another title', () => {
  const ws = workspace();
  const list = (...args) => ws.run('apply-list.mjs', ...args);
  const job = (role, url) => ['--company', 'Acme', '--role', role, '--url', url];
  assert.match(list('skip', ...job('Backend Engineer', GH), '--kind', 'sign_in', '--note', 'needs an account').stdout, /#1 +Acme — Backend Engineer \[agent pick\]  · skipped: sign_in \(needs an account\)/);
  assert.match(list('skip', ...job('Backend Engineer', GH), '--kind', 'closed').stdout, /#1 .*skipped: closed/, 'the same row');
  assert.match(list('skip', '--kind', 'closed').stderr, /skip <id> --kind/);
  assert.equal(ws.run('track.mjs', 'add', ...job('Data Engineer', 'https://boards.greenhouse.io/acme/jobs/333'), '--status', 'applied').status, 0);
  assert.match(list('skip', ...job('Data Engineer', 'https://boards.greenhouse.io/acme/jobs/333'), '--kind', 'closed').stderr, /an application for this posting went in already: Acme — Data Engineer/);
  list('add', ...job('Office Manager', 'https://acme.com/jobs/4123'), '--by', 'agent');
  assert.match(list('add', ...job('ML Engineer', 'https://acme.com/jobs/4123'), '--by', 'agent').stdout, /^Not added\. This link is on the list already: #2 Acme — Office Manager\. Add it with --force/m);
  // Typed into the file: no state, no word on who added it, a state of their own.
  const file = join(ws.home, 'data', 'apply-list.tsv');
  writeFileSync(file, `${readFileSync(file, 'utf8')}3\t\tGlobex\tEngineer\n4\t\tInitech\tEngineer\t\t\t\tyes\tlater\n`);
  const shown = list().stdout;
  assert.match(shown, /#3 +Globex — Engineer  · waiting for approval/);
  assert.match(shown, /#4 +Initech — Engineer  · later/);
  assert.match(shown, /0 ready · 2\/40 picks waiting/);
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
