import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FETCHERS, payRange, paySentence } from '../scripts/lib/boards.mjs';
import { detectPosting, postingKey } from '../scripts/lib/links.mjs';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

// Runs a fetcher against canned answers; `calls` are the addresses it asked.
async function scan(ats, company, handler, opts = { waitMs: 1 }) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, o = {}) => { calls.push(String(url)); assert.ok(o.signal, 'every request has a deadline'); return handler(String(url), calls.length, o); };
  try { return { jobs: await FETCHERS[ats](company, opts), calls }; } finally { globalThis.fetch = real; }
}
const acme = { name: 'Acme', board: 'acme' };

test('Greenhouse: remote from the place or the title, and text safe to write in a list', async () => {
  const { jobs, calls } = await scan('greenhouse', acme, () => json({ jobs: [
    { id: 1, title: 'Data\u001b[31m  Engineer ', location: { name: 'Work from Home' }, absolute_url: 'https://boards.greenhouse.io/acme/jobs/1', first_published: '2026-12-01T10:00:00Z' },
    { id: 2, title: 'Backend Engineer (Fully Remote)', location: { name: 'New York' }, absolute_url: 'https://boards.greenhouse.io/acme/jobs/2', updated_at: '2026-12-02T10:00:00Z' },
    { id: 3, title: 'Remote Sensing Engineer', location: { name: 'Boulder, CO' }, absolute_url: 'https://boards.greenhouse.io/acme/jobs/3' },
    { title: 'No id' },
  ] }));
  assert.deepEqual(calls, ['https://boards-api.greenhouse.io/v1/boards/acme/jobs']);
  assert.deepEqual(jobs.map((j) => [j.id, j.title, j.remote, j.posted]), [
    ['gh:acme:1', 'Data [31m Engineer', true, '2026-12-01'], ['gh:acme:2', 'Backend Engineer (Fully Remote)', true, '2026-12-02'], ['gh:acme:3', 'Remote Sensing Engineer', false, ''],
  ]);
  assert.deepEqual(Object.keys(jobs[0]).sort(), ['company', 'id', 'location', 'posted', 'remote', 'salary', 'title', 'url']);
});

test("a posting's link is the board's own, http too, or the one its job system would give it", async () => {
  const link = async (ats, body) => (await scan(ats, acme, () => json(body))).jobs[0].url;
  for (const url of ['http://careers.acme.example/jobs/1?gh_jid=1', 'https://boards.greenhouse.io/acme/jobs/1']) assert.equal(await link('greenhouse', { jobs: [{ id: 1, title: 'Engineer', absolute_url: url }] }), url);
  for (const absolute_url of [undefined, '', 'javascript:alert(1)', 'https://a b']) assert.equal(await link('greenhouse', { jobs: [{ id: 1, title: 'Engineer', absolute_url }] }), 'https://boards.greenhouse.io/acme/jobs/1');
  assert.equal(await link('lever', [{ id: 'a-1', text: 'Engineer' }]), 'https://jobs.lever.co/acme/a-1');
  assert.equal(await link('ashby', { jobs: [{ id: 'b-2', title: 'Engineer' }] }), 'https://jobs.ashbyhq.com/acme/b-2');
});

test('Lever: pay with its period, or in the words of the pay section; the European host', async () => {
  const posting = (o) => ({ id: 'a', text: 'Engineer', hostedUrl: 'https://jobs.lever.co/acme/a', categories: { location: 'Paris' }, createdAt: Date.parse('2026-12-01'), ...o });
  const pay = async (o) => (await scan('lever', acme, () => json([posting(o)]))).jobs[0].salary;
  assert.equal(await pay({ salaryRange: { currency: 'USD', interval: 'per-year-salary', min: 180000, max: 220000 } }), 'USD 180,000–220,000');
  assert.equal(await pay({ salaryRange: { currency: 'USD', interval: 'per-hour-wage', min: 50, max: 60 } }), 'USD 50–60 per hour');
  assert.equal(await pay({ salaryRange: { currency: 'USD', interval: 'bi-week-salary', min: 4000, max: 5000 } }), 'USD 4,000–5,000 (bi-week-salary)', 'a period it does not know stays in the vendor\'s word');
  assert.equal(await pay({ salaryRange: { min: 0, max: 0 }, salaryDescriptionPlain: 'We pay fairly.\nA $5,000 signing bonus.\nThe base salary range is $120,000 - $150,000 a year. Benefits follow.' }), 'The base salary range is $120,000 - $150,000 a year.');
  assert.equal(await pay({ salaryDescriptionPlain: 'Your profile: 5 years of Go.' }), '');

  const eu = await scan('lever', acme, (url) => (url.startsWith('https://api.eu.lever.co/') ? json([posting({ workplaceType: 'hybrid', text: 'Engineer (Remote)' })]) : json({ ok: false }, 404)));
  assert.equal(eu.jobs.length, 1);
  assert.equal(eu.jobs[0].remote, false, "the board's own field decides");
  assert.deepEqual(eu.calls, ['https://api.lever.co/v0/postings/acme?mode=json', 'https://api.eu.lever.co/v0/postings/acme?mode=json']);
});

test('a vendor that never answers is waited for once, not for each of its boards', async () => {
  const { FETCHERS: fresh } = await import('../scripts/lib/boards.mjs?silent'); // what a run remembers starts anew
  const real = globalThis.fetch;
  const asked = [];
  const hang = (signal) => new Promise((_, no) => { const socket = setInterval(() => {}, 5); signal.addEventListener('abort', () => { clearInterval(socket); no(signal.reason); }); });
  globalThis.fetch = (url, { signal }) => { asked.push(new URL(url).hostname); return url.includes('workable') ? hang(signal) : Promise.resolve(json({ jobs: [] })); };
  const opts = { timeoutMs: 20, waitMs: 1 };
  try {
    const said = await Promise.all(['a', 'b', 'c', 'd'].map((board) => fresh.workable({ name: board, board }, opts).catch((e) => e)));
    assert.match(said[0].message, /no answer within 0s from apply\.workable\.com/);
    for (const e of said.slice(1)) assert.match(e.message, /^not read: workable\.com doesn't answer just now$/);
    assert.ok(said.every((e) => e.late && e.host === 'apply.workable.com'));
    assert.equal(asked.length, 2, 'one board, twice');
    assert.equal((await fresh.greenhouse(acme, opts)).length, 0, 'the others are asked');
    // Out of time altogether: nothing more is asked.
    asked.length = 0;
    await assert.rejects(fresh.greenhouse(acme, { ...opts, until: Date.now() - 1 }), (e) => e.late && /the scan ran out of time/.test(e.message));
    assert.equal(asked.length, 0);
  } finally { globalThis.fetch = real; }
});

test('SmartRecruiters: page by page, and what was not read is said', async () => {
  const pages = (total, stop = Infinity) => (url) => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    if (offset >= stop) return json({}, 400);
    return json({ totalFound: total, content: Array.from({ length: Math.max(0, Math.min(100, total - offset)) }, (_, i) => ({ id: `${offset + i}`, name: 'Engineer', location: {} })) });
  };
  const read = async (...a) => { const { jobs, calls } = await scan('smartrecruiters', acme, pages(...a)); return [jobs.length, jobs.unread, calls.length]; };
  assert.deepEqual(await read(250), [250, 0, 3]);
  assert.deepEqual(await read(2500), [2500, 0, 26]);
  assert.deepEqual(await read(6000), [5000, 1000, 50]);
  assert.deepEqual(await read(900, 300), [300, 600, 4], 'what was read before it failed counts');
});

test('pay in short: one end missing, one figure, nothing', () => {
  assert.equal(payRange({ min: 60000, currency: 'eur' }), 'from EUR 60,000');
  assert.equal(payRange({ max: '4500', currency: 'EUR', per: 'month' }), 'up to EUR 4,500 per month');
  assert.equal(payRange({ min: 90, max: 90, currency: 'GBP', per: 'day' }), 'GBP 90 per day');
  assert.equal(payRange({}), '');
  assert.equal(payRange(), '');
  assert.equal(paySentence(`Salary: €70,000 ${'and more words '.repeat(20)}`).length <= 161, true);
});

test('a board that answers with a megabyte of digits does not hold the scan', () => {
  const started = Date.now();
  paySentence('9'.repeat(1_000_000));
  paySentence('9 '.repeat(500_000));
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
});

test('Ashby: hybrid beats the remote tick, and every location counts', async () => {
  const { jobs } = await scan('ashby', acme, () => json({ jobs: [
    { id: 'x', title: 'Engineer', location: 'London', secondaryLocations: [{ location: 'Berlin' }], workplaceType: 'Hybrid', isRemote: true, jobUrl: 'https://jobs.ashbyhq.com/acme/x' },
    { id: 'y', title: 'Engineer', location: 'London', isRemote: true, jobUrl: 'https://jobs.ashbyhq.com/acme/y' },
    { id: 'z', title: 'Hidden', isListed: false },
  ] }));
  assert.deepEqual(jobs.map((j) => [j.location, j.remote]), [['London • Berlin', false], ['London', true]]);
});

test('SmartRecruiters: every page, countries by name', async () => {
  const page = (n, from) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), name: 'Engineer', location: { city: 'Berlin', country: 'de', remote: false, hybrid: true }, releasedDate: '2026-12-01T00:00:00Z' }));
  const { jobs, calls } = await scan('smartrecruiters', acme, (url) => json({ totalFound: 103, content: url.endsWith('offset=0') ? page(100, 0) : page(3, 100) }));
  assert.equal(jobs.length, 103);
  assert.equal(calls.length, 2);
  assert.equal(jobs[0].location, 'Berlin, Germany');
  assert.equal(jobs[0].url, 'https://jobs.smartrecruiters.com/acme/0');
});

test('Workable: a role in several places is one posting, under the link the check reads', async () => {
  const x = { title: 'Implementation Engineer', shortcode: 'A1B2C3', shortlink: 'https://apply.workable.com/j/A1B2C3', published_on: '2026-12-05' };
  const { jobs, calls } = await scan('workable', acme, () => json({ name: 'Acme', jobs: [
    { ...x, city: 'London', state: 'England', country: 'United Kingdom' }, { ...x, city: '', state: '', country: 'Poland' },
    { title: 'Tech Lead', shortcode: 'D4E5F6', telecommuting: true, published_on: '2026-12-06' },
  ] }));
  assert.deepEqual(calls, ['https://apply.workable.com/api/v1/widget/accounts/acme']);
  assert.deepEqual(jobs.map((j) => [j.id, j.location, j.remote, j.posted]), [['wk:acme:A1B2C3', 'London, England, United Kingdom • Poland', false, '2026-12-05'], ['wk:acme:D4E5F6', 'Remote', true, '2026-12-06']]);
  assert.deepEqual(detectPosting(jobs[0].url), { ats: 'workable', board: 'acme', id: 'A1B2C3' });
});

test('Recruitee: places, dates and pay; the vendor\'s demo posting is not a job', async () => {
  const { jobs, calls } = await scan('recruitee', { name: 'Acme', board: 'Acme' }, () => json({ offers: [
    { id: 7, slug: 'backend-engineer', title: 'Backend Engineer', location: 'Zürich, Switzerland', locations: [{ name: 'HQ', city: 'Zürich', country: 'Switzerland' }, { name: 'remote in Germany', country: 'Germany' }], remote: false, published_at: '2026-12-01 12:00:00 UTC', careers_url: 'https://careers.acme.example/o/backend-engineer', salary: { min: '60000', max: '80000', period: 'year', currency: 'EUR' } },
    { id: 8, title: 'Senior Marketer (Sample)', careers_url: 'https://acme.recruitee.com/o/sample' },
  ] }));
  assert.deepEqual(calls, ['https://acme.recruitee.com/api/offers/']);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0], {
    id: 'rc:Acme:backend-engineer', company: 'Acme', title: 'Backend Engineer', location: 'Zürich, Switzerland • remote in Germany, Germany', url: 'https://acme.recruitee.com/o/backend-engineer',
    posted: '2026-12-01', remote: true, salary: 'EUR 60,000–80,000',
  });
  assert.equal(postingKey(detectPosting(jobs[0].url)), 'rc:acme/backend-engineer');
});

test('a board that stumbles is asked once more; one that says no, or answers something else, is not', async () => {
  const again = await scan('greenhouse', acme, (_, n) => (n === 1 ? json({}, 503) : json({ jobs: [{ id: 1, title: 'Engineer' }] })));
  assert.equal(again.calls.length, 2);
  assert.equal(again.jobs.length, 1);
  await assert.rejects(scan('greenhouse', acme, () => json({}, 404)), (e) => e.status === 404);
  await assert.rejects(scan('greenhouse', acme, () => json({ hello: 1 })), /not a job board/);
  await assert.rejects(scan('greenhouse', acme, () => new Response('<html>', { status: 200 })), /not a job board/);
  const hang = (_, __, o) => new Promise((resolve, reject) => {
    const hold = setTimeout(() => reject(new Error('the deadline never fired')), 5000);
    o.signal.addEventListener('abort', () => { clearTimeout(hold); reject(o.signal.reason); });
  });
  await assert.rejects(scan('greenhouse', acme, hang, { timeoutMs: 20, waitMs: 1 }), /no answer within/);
});

test('too many requests: waited out in steps, but once a run, and never for an hour', async () => {
  const limited = (headers) => json({ error: 'slow down' }, 429, headers);
  const third = await scan('lever', acme, (_, n) => (n < 3 ? limited({ 'retry-after': '0' }) : json([{ id: 'a', text: 'Engineer', hostedUrl: 'https://jobs.lever.co/acme/a' }])));
  assert.deepEqual([third.calls.length, third.jobs.length], [3, 1]);
  let asked = 0;
  const always = () => { asked++; return limited(); };
  await assert.rejects(scan('ashby', acme, always), (e) => e.status === 429);
  assert.equal(asked, 4);
  await assert.rejects(scan('ashby', { name: 'Other', board: 'other' }, always), (e) => e.status === 429);
  assert.equal(asked, 5, 'the next company on that system is not waited for again');
  await assert.rejects(scan('smartrecruiters', acme, () => { asked++; return limited({ 'retry-after': '3600' }); }), (e) => e.status === 429);
  assert.equal(asked, 6);
});

test('a wait that would outlast the scan is not begun', async () => {
  const { FETCHERS: fresh } = await import('../scripts/lib/boards.mjs?late'); // what a run remembers starts anew
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async () => { asked++; return json({}, 429, { 'retry-after': '5' }); };
  const began = Date.now();
  try {
    await assert.rejects(fresh.greenhouse(acme, { waitMs: 1, until: Date.now() + 2000 }), (e) => e.status === 429);
  } finally { globalThis.fetch = real; }
  assert.equal(asked, 1);
  assert.ok(Date.now() - began < 1500);
});

test('Workable boards are asked one at a time', async () => {
  const real = globalThis.fetch;
  let open = 0;
  let most = 0;
  globalThis.fetch = async (url) => {
    most = Math.max(most, ++open);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    open--;
    return String(url).endsWith('/gone') ? json({}, 404) : json({ jobs: [{ title: 'Engineer', shortcode: 'A1' }] });
  };
  try {
    const r = await Promise.allSettled(['one', 'gone', 'three'].map((board) => FETCHERS.workable({ name: board, board }, { waitMs: 1 })));
    assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'rejected', 'fulfilled']);
    assert.equal(most, 1);
  } finally { globalThis.fetch = real; }
});
