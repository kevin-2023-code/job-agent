import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BOARDS, FETCHERS } from '../scripts/lib/boards.mjs';
import { ATS_ORDER } from '../scripts/lib/discover.mjs';
import { detectPosting, linkKey, postingKey, seenKey, titleKey, whatLink } from '../scripts/lib/links.mjs';
import { EXIT, aggregatorOf, checkPosting, formatCheck, historyFor, historyLine, readHistory, withHistory } from '../scripts/lib/liveness.mjs';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { formatSeen, readSeen, rememberSeen, seenId } from '../scripts/lib/seen.mjs';

const NOW = new Date('2026-12-08T12:00:00Z');
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const redirect = (location) => new Response(null, { status: 302, headers: { location } });

// Run fn with fetch replaced by handler(url, options); the calls made are passed to fn.
async function withFetch(handler, fn) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    return handler(String(url), opts);
  };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}
const check = (url, handler, opts = {}) => withFetch(handler, async (calls) => ({ r: await checkPosting(url, { now: NOW, ...opts }), calls }));

test('detectPosting reads the posting links of each supported ATS', () => {
  const lv = '5f1c2d3e-aaaa-bbbb-cccc-1234567890ab';
  const ab = '0b7c4a2e-1111-2222-3333-444455556666';
  const cases = [
    ['https://job-boards.greenhouse.io/acme/jobs/4012345', { ats: 'greenhouse', board: 'acme', id: '4012345' }],
    ['https://boards.greenhouse.io/acme/jobs/4012345?gh_src=abc#app', { ats: 'greenhouse', board: 'acme', id: '4012345' }],
    ['https://boards.eu.greenhouse.io/embed/job_app?for=acme&token=4012345', { ats: 'greenhouse', board: 'acme', id: '4012345' }],
    ['https://www.acme.example/careers/roles?gh_jid=4012345', { ats: 'greenhouse', id: '4012345', host: 'www.acme.example' }],
    [`https://jobs.lever.co/acme/${lv}`, { ats: 'lever', apiHost: 'api.lever.co', board: 'acme', id: lv }],
    [`https://jobs.lever.co/acme/${lv}/apply`, { ats: 'lever', apiHost: 'api.lever.co', board: 'acme', id: lv }],
    [`https://jobs.eu.lever.co/acme/${lv}`, { ats: 'lever', apiHost: 'api.eu.lever.co', board: 'acme', id: lv }],
    [`https://jobs.ashbyhq.com/acme/${ab}`, { ats: 'ashby', board: 'acme', id: ab }],
    [`https://jobs.ashbyhq.com/acme/${ab}/application`, { ats: 'ashby', board: 'acme', id: ab }],
    ['https://jobs.smartrecruiters.com/AcmeCorp/743999912345678-senior-backend-engineer', { ats: 'smartrecruiters', board: 'AcmeCorp', id: '743999912345678' }],
    ['https://apply.workable.com/acme/j/A1B2C3D4E5/', { ats: 'workable', board: 'acme', id: 'A1B2C3D4E5' }],
    ['https://apply.workable.com/acme/jobs/view/A1B2C3D4E5', { ats: 'workable', board: 'acme', id: 'A1B2C3D4E5' }],
    ['https://apply.workable.com/j/A1B2C3D4E5', { ats: 'workable', id: 'A1B2C3D4E5' }],
    ['https://acme.recruitee.com/o/senior-backend-engineer', { ats: 'recruitee', board: 'acme', id: 'senior-backend-engineer' }],
  ];
  for (const [url, want] of cases) assert.deepEqual(detectPosting(url), want, url);

  for (const url of [
    'https://boards.greenhouse.io/acme', // a board, not a posting
    'https://jobs.lever.co/acme',
    'https://jobs.lever.co/..%2F..%2Fadmin/x', // a segment that could change the API path
    'https://acme.example/careers/123',
    'ftp://jobs.lever.co/acme/x',
    'not a url',
  ]) assert.equal(detectPosting(url), null, url);
});

test('every system the scan reads has its links, its turn in discover, and a question for the check', async () => {
  const board = { // with one posting, as each system answers
    greenhouse: { jobs: [{ id: 1, title: 'Engineer' }] },
    lever: [{ id: 'a-1', text: 'Engineer' }],
    ashby: { jobs: [{ id: 'b-2', title: 'Engineer' }] },
    smartrecruiters: { content: [{ id: '3', name: 'Engineer' }] },
    workable: { jobs: [{ shortcode: 'C4', title: 'Engineer' }] },
    recruitee: { offers: [{ slug: 'engineer', title: 'Engineer' }] },
  };
  assert.deepEqual(Object.keys(board), Object.keys(BOARDS));
  assert.deepEqual(ATS_ORDER.map((ats) => BOARDS[ats].rank), Object.keys(BOARDS).map((_, i) => i + 1));
  assert.equal(new Set(Object.values(BOARDS).map((b) => b.prefix)).size, Object.keys(BOARDS).length, 'no two share a prefix');
  for (const [ats, { name, domain }] of Object.entries(BOARDS)) {
    const [job] = await withFetch(() => json(board[ats]), () => FETCHERS[ats]({ name: 'Acme', board: 'acme' }));
    assert.equal(detectPosting(job.url)?.ats, ats, job.url);
    assert.equal(postingKey(detectPosting(job.url)), seenKey(job.id), 'the check knows the posting by the id the scan keeps');
    assert.equal(whatLink(new URL('/acme', job.url)), 'list', `a page on ${domain} that names no posting`);
    const { r, calls } = await check(job.url, () => json({}, 500));
    assert.deepEqual([r.ats, r.key, r.reason], [ats, seenKey(job.id), `${name} answered HTTP 500`]);
    assert.ok(new URL(calls[0].url).hostname.endsWith(domain), calls[0].url);
  }
});

test('aggregators are recognised, ATS hosts are not', () => {
  for (const url of ['https://www.linkedin.com/jobs/view/4000001', 'https://uk.indeed.com/viewjob?jk=abc', 'https://www.indeed.co.uk/viewjob?jk=abc', 'https://www.builtinnyc.com/job/x/1', 'https://wellfound.com/jobs/1', 'https://www.builtinchicago.org/job/x/1', 'https://web3.career/engineer-acme/1', 'https://jobspresso.co/job/engineer/']) {
    assert.ok(aggregatorOf(url), url);
  }
  for (const url of ['https://jobs.lever.co/acme/1', 'https://boards.greenhouse.io/acme/jobs/1', 'nonsense']) assert.equal(aggregatorOf(url), '', url);
});

test('Greenhouse: 200 is open, with the facts, the age and a polite request', async () => {
  const { r, calls } = await check('https://job-boards.greenhouse.io/acme/jobs/4012345', (url) => {
    assert.equal(url, 'https://boards-api.greenhouse.io/v1/boards/acme/jobs/4012345');
    return json({ id: 4012345, title: 'Senior Backend Engineer', company_name: 'Acme Robotics', location: { name: 'Remote, US' }, first_published: '2026-11-28T09:00:00Z', updated_at: '2026-12-01T09:00:00Z', absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/4012345' });
  });
  assert.equal(r.status, 'open');
  assert.equal(r.ats, 'greenhouse');
  assert.equal(r.title, 'Senior Backend Engineer');
  assert.equal(r.company, 'Acme Robotics');
  assert.equal(r.location, 'Remote, US');
  assert.equal(r.posted, '2026-11-28');
  assert.equal(r.updated, '2026-12-01');
  assert.equal(r.age_days, 10);
  assert.equal(r.age_from, 'posted');
  assert.equal(r.canonical_url, 'https://job-boards.greenhouse.io/acme/jobs/4012345');
  assert.equal(EXIT[r.status], 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.headers['user-agent'], 'job-agent');
  assert.ok(calls[0].opts.signal, 'every request has a deadline');
  assert.equal(calls[0].opts.redirect, 'error');
});

test('Greenhouse: 404 is closed once the board answers without the posting', async () => {
  const { r, calls } = await check('https://boards.greenhouse.io/acme/jobs/4012345', (url) => (
    url.endsWith('/jobs/4012345') ? json({ status: 404 }, 404) : json({ jobs: [{ id: 999, title: 'Other role' }] })
  ));
  assert.equal(r.status, 'closed');
  assert.match(r.reason, /404/);
  assert.equal(calls[1].url, 'https://boards-api.greenhouse.io/v1/boards/acme/jobs');
  assert.equal(EXIT[r.status], 1);
});

test('Greenhouse: a 404 on a board that is gone, or that still lists the posting, stays unknown', async () => {
  const gone = await check('https://boards.greenhouse.io/acme/jobs/4012345', () => json({}, 404));
  assert.equal(gone.r.status, 'unknown');
  assert.match(gone.r.next, /job-agent discover/);
  const listed = await check('https://boards.greenhouse.io/acme/jobs/4012345', (url) => (
    url.endsWith('/jobs/4012345') ? json({}, 404) : json({ jobs: [{ id: 4012345 }] })
  ));
  assert.equal(listed.r.status, 'unknown');
});

test('Greenhouse: a 410 stands when the board list cannot be read', async () => {
  const { r } = await check('https://boards.greenhouse.io/acme/jobs/4012345', (url) => {
    if (url.endsWith('/jobs/4012345')) return json({}, 410);
    throw new TypeError('fetch failed');
  });
  assert.equal(r.status, 'closed');
  assert.match(r.reason, /410/);
});

test('Greenhouse: gh_jid on a company site finds its board through the embed redirect', async () => {
  const { r, calls } = await check('https://www.acme.example/careers/roles?gh_jid=4012345', (url, opts) => {
    if (url.startsWith('https://boards.greenhouse.io/embed/job_app')) {
      assert.equal(opts.redirect, 'manual');
      return redirect('https://job-boards.greenhouse.io/embed/job_app?for=acme&token=4012345');
    }
    return json({ id: 4012345, title: 'Data Engineer', location: { name: 'Berlin' }, updated_at: '2026-12-06T09:00:00Z' });
  });
  assert.equal(r.status, 'open');
  assert.equal(r.board, 'acme');
  assert.equal(calls[1].url, 'https://boards-api.greenhouse.io/v1/boards/acme/jobs/4012345');
  assert.equal(r.company, 'acme', 'no company name from the API or portals.yml: the board name');
  assert.equal(r.age_from, 'updated');
  assert.equal(r.age_days, 2);
});

test('the company name comes from portals.yml when the vendor gives none', async () => {
  const portals = { companies: [{ name: 'Acme Robotics', ats: 'lever', board: 'acme' }] };
  const { r } = await check('https://jobs.lever.co/acme/abc-123', () => json({ id: 'abc-123', text: 'Platform Engineer', categories: { allLocations: ['London'] }, workplaceType: 'hybrid', createdAt: Date.parse('2026-12-01T00:00:00Z'), hostedUrl: 'https://jobs.lever.co/acme/abc-123' }), { portals });
  assert.equal(r.status, 'open');
  assert.equal(r.company, 'Acme Robotics');
  assert.equal(r.location, 'London · Hybrid');
  assert.equal(r.posted, '2026-12-01');
});

test('Lever: a 404 is not proof, so it stays unknown', async () => {
  const { r } = await check('https://jobs.lever.co/acme/abc-123', () => json({ ok: false }, 404));
  assert.equal(r.status, 'unknown');
  assert.equal(EXIT[r.status], 2);
});

test('a network error or a timeout is unknown, never closed', async () => {
  const net = await check('https://boards.greenhouse.io/acme/jobs/1', () => { throw new TypeError('fetch failed'); });
  assert.equal(net.r.status, 'unknown');
  assert.match(net.r.reason, /network error/);
  // A request that never answers. AbortSignal.timeout's timer doesn't keep Node alive (a
  // real request's socket does), so hold the event loop open until the deadline fires.
  const slow = await check('https://jobs.lever.co/acme/abc-123', (url, opts) => new Promise((resolve, reject) => {
    const hold = setTimeout(() => reject(new Error('the deadline never fired')), 5000);
    opts.signal.addEventListener('abort', () => { clearTimeout(hold); reject(opts.signal.reason); });
  }), { timeoutMs: 20 });
  assert.equal(slow.r.status, 'unknown');
  assert.match(slow.r.reason, /no answer within/);
  const busy = await check('https://boards.greenhouse.io/acme/jobs/1', () => json({}, 503));
  assert.equal(busy.r.status, 'unknown');
});

test('Ashby: listed is open, unlisted is open with a note, absent from the board proves nothing', async () => {
  const id = '0b7c4a2e-1111-2222-3333-444455556666';
  const url = `https://jobs.ashbyhq.com/acme/${id}`;
  const board = (jobs) => () => json({ jobs });
  const open = await check(url, board([{ id: id.toUpperCase(), title: 'ML Engineer', location: 'New York', isRemote: true, publishedAt: '2026-12-02T00:00:00Z', jobUrl: url }]));
  assert.equal(open.r.status, 'open');
  assert.equal(open.r.location, 'New York · Remote');
  assert.equal(open.calls[0].url, 'https://api.ashbyhq.com/posting-api/job-board/acme');
  const unlisted = await check(url, board([{ id, title: 'ML Engineer', isListed: false }]));
  assert.equal(unlisted.r.status, 'open');
  assert.match(unlisted.r.notes[0], /unlisted/);
  const absent = await check(url, board([{ id: 'another', title: 'Other' }]));
  assert.equal(absent.r.status, 'unknown'); // an unlisted posting stays open behind its link
  assert.match(absent.r.next, /Open the posting page/);
  const noBoard = await check(url, () => json({}, 404));
  assert.equal(noBoard.r.status, 'unknown');
});

test("Ashby on the company's own site: the same posting as on Ashby's, and only a board that lists it says anything", async () => {
  const id = '0b7c4a2e-1111-2222-3333-444455556666';
  const url = `https://www.acme.example/careers?ashby_jid=${id}&utm_source=x`;
  assert.deepEqual(detectPosting(url), { ats: 'ashby', id, host: 'www.acme.example' });
  assert.equal(detectPosting('https://www.acme.example/careers?ashby_jid=12'), null);
  assert.equal(linkKey(url), linkKey(`https://jobs.ashbyhq.com/acme/${id}`));
  assert.notEqual(linkKey(url), linkKey(url.replace(id, '0b7c4a2e-1111-2222-3333-444455557777')));
  const listed = json({ jobs: [{ id, title: 'ML Engineer', jobUrl: `https://jobs.ashbyhq.com/acme/${id}` }] });
  const open = await check(url, (asked) => (asked.endsWith('/acme') ? listed : json({}, 404)));
  assert.deepEqual([open.r.status, open.r.board, open.r.title, open.calls.length], ['open', 'acme', 'ML Engineer', 1]);
  const portals = { companies: [{ name: 'Acme', ats: 'ashby', board: 'acme-robotics' }] };
  const { calls } = await check(url, () => json({}, 404), { portals });
  assert.deepEqual(calls.map((c) => c.url.split('/').at(-1)), ['acme-robotics', 'acme'], 'the board in portals.yml first');
  const other = await check(url, () => json({ jobs: [{ id: 'another', title: 'Other' }] }));
  assert.equal(other.r.status, 'unknown', 'a board guessed from the address may be somebody else\'s');
  assert.match(other.r.next, /Open the posting page/);
});

test('a location in a shape nobody expects is left out, and the posting is still read', async () => {
  const id = '0b7c4a2e-1111-2222-3333-444455556666';
  for (const odd of ['Berlin', 5, true, {}, null, [null, { location: 7 }, 'x']]) {
    const lever = await check(`https://jobs.lever.co/acme/${id}`, () => json({ id, text: 'ML Engineer', categories: { location: 'Berlin', allLocations: odd } }));
    assert.deepEqual([lever.r.status, lever.r.location], ['open', Array.isArray(odd) ? 'x' : 'Berlin'], JSON.stringify(odd));
    const ashby = await check(`https://jobs.ashbyhq.com/acme/${id}`, () => json({ jobs: [{ id, title: 'ML Engineer', location: 'Berlin', secondaryLocations: odd }] }));
    assert.deepEqual([ashby.r.status, ashby.r.location], ['open', 'Berlin'], JSON.stringify(odd));
  }
});

test('SmartRecruiters: active decides; a 404 proves nothing', async () => {
  const url = 'https://jobs.smartrecruiters.com/AcmeCorp/743999912345678-senior-backend-engineer';
  const posting = (active) => () => json({ id: '743999912345678', name: 'Senior Backend Engineer', active, company: { name: 'Acme Corp' }, location: { city: 'Austin', country: 'us', remote: false }, releasedDate: '2026-11-30T00:00:00Z' });
  assert.equal((await check(url, posting(true))).r.status, 'open');
  const closed = await check(url, posting(false));
  assert.equal(closed.r.status, 'closed');
  assert.equal(closed.r.company, 'Acme Corp');
  assert.equal((await check(url, () => json({}, 404))).r.status, 'unknown');
});

test('Workable: published is open, 404 is closed, another state is unknown; a share link resolves its account', async () => {
  const url = 'https://apply.workable.com/acme/j/A1B2C3D4E5/';
  assert.equal((await check(url, () => json({ state: 'published', title: 'Designer', remote: true }))).r.status, 'open');
  assert.equal((await check(url, () => json({ error: 'Job not found' }, 404))).r.status, 'closed');
  assert.equal((await check(url, () => json({ state: 'archived', title: 'Designer' }))).r.status, 'unknown');
  const share = await check('https://apply.workable.com/j/A1B2C3D4E5', (u) => (
    u === 'https://apply.workable.com/j/A1B2C3D4E5' ? redirect('/acme/j/A1B2C3D4E5') : json({ state: 'published', title: 'Designer' })
  ));
  assert.equal(share.r.status, 'open');
  assert.equal(share.calls[1].url, 'https://apply.workable.com/api/v2/accounts/acme/jobs/A1B2C3D4E5');
  assert.equal(share.r.canonical_url, 'https://apply.workable.com/acme/j/A1B2C3D4E5/');
});

test('Recruitee: an offer on the public list is open, one that is not proves nothing', async () => {
  const url = 'https://acme.recruitee.com/o/senior-backend-engineer';
  const offers = (list) => () => json({ offers: list });
  const open = await check(url, offers([{ id: 7, slug: 'senior-backend-engineer', title: 'Senior Backend Engineer', company_name: 'Acme', city: 'Amsterdam', country: 'Netherlands', published_at: '2026-12-01 12:00:00 UTC', careers_url: url }]));
  assert.equal(open.r.status, 'open');
  assert.equal(open.r.posted, '2026-12-01');
  assert.equal(open.calls[0].url, 'https://acme.recruitee.com/api/offers/');
  const absent = await check(url, offers([{ id: 8, slug: 'designer', title: 'Designer' }]));
  assert.equal(absent.r.status, 'unknown'); // an offer can be shared by link only
  assert.match(absent.r.next, /Open the posting page/);
});

test('an aggregator or an unsupported link is unknown and asks nothing', async () => {
  const agg = await check('https://www.linkedin.com/jobs/view/4000001', () => { throw new Error('no request expected'); });
  assert.equal(agg.r.status, 'unknown');
  assert.match(agg.r.next, /employer/);
  assert.equal(agg.calls.length, 0);
  const other = await check('https://careers.acme.example/jobs/123', () => { throw new Error('no request expected'); });
  assert.equal(other.r.status, 'unknown');
  assert.equal(other.calls.length, 0);
  assert.equal((await check('not a link', () => json({}))).r.status, 'unknown');
});

test('linkKey: one posting under every link it is shared by, two postings never', () => {
  const same = [
    ['https://boards.greenhouse.io/acme/jobs/111?gh_src=abc', 'https://job-boards.greenhouse.io/acme/jobs/111'],
    ['https://acme.example/careers?gh_jid=77&gh_src=z', 'https://boards.greenhouse.io/acme/jobs/77'],
    ['https://careers.acme.example/jobs/data-engineer-88?utm_source=linkedin&utm_medium=x', 'https://www.careers.acme.example/jobs/data-engineer-88/'],
    ['https://careers.acme.example/jobs/data-engineer-88/apply?source=LinkedIn', 'https://careers.acme.example/jobs/data-engineer-88#apply'],
    ['https://careers.acme.example/openings?job=1&view=full&from=list', 'https://careers.acme.example/openings?job=1'],
    ['https://acme.example/careers/8841?ref=twitter', 'https://acme.example/careers/8841'],
    ['https://www.linkedin.com/jobs/view/4000001/?trackingId=x&refId=y', 'https://www.linkedin.com/jobs/view/data-engineer-at-acme-4000001'],
    ['https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4000001', 'https://de.linkedin.com/jobs/view/4000001'],
    ['https://www.indeed.com/viewjob?jk=abc123&from=serp&vjs=3', 'https://www.indeed.com/viewjob?jk=abc123'],
    ['https://acme.wd5.myworkdayjobs.com/en-US/External/job/Boston-MA/Data-Engineer_JR-1234?source=LinkedIn', 'https://acme.wd5.myworkdayjobs.com/External/job/Boston-MA/Data-Engineer_JR-1234/apply/autofillWithResume'],
    ['https://careers-acme.icims.com/jobs/1234/data-engineer/job?mode=job&iis=x', 'https://careers-acme.icims.com/jobs/1234/data-engineer/job'],
    ['https://acme.jobs.personio.de/job/1234?language=de&_pc=99#apply', 'https://acme.jobs.personio.com/job/1234'],
    ['https://acme.wd5.myworkdayjobs.com/External/job/Boston-MA/Data-Engineer_JR-1234?gh_jid=77', 'https://acme.wd5.myworkdayjobs.com/External/job/Boston-MA/Data-Engineer_JR-1234'],
    ['https://careers.acme.example/#/jobs/1?lang=de', 'https://careers.acme.example/#/jobs/1'],
    ['https://careers-acme.icims.com/jobs/1234/data-engineer/job?gh_jid=77', 'https://careers-acme.icims.com/jobs/1234/data-engineer/job'],
  ];
  for (const [a, b] of same) assert.equal(linkKey(a), linkKey(b), `${a} is ${b}`);
  const different = [
    ['https://careers.acme.example/openings?job=1', 'https://careers.acme.example/openings?job=2'],
    ['https://acme.example/careers?ref=8841', 'https://acme.example/careers?ref=8842'],
    ['https://careers.acme.example/#/jobs/1', 'https://careers.acme.example/#/jobs/2'],
    ['https://careers.acme.example/#/job?id=1&lang=de', 'https://careers.acme.example/#/job?id=2&lang=de'],
    ['https://www.indeed.com/viewjob?jk=abc123', 'https://www.indeed.com/viewjob?jk=abc124'],
    ['https://www.linkedin.com/jobs/view/4000001', 'https://www.linkedin.com/jobs/view/4000002'],
    ['https://acme.wd5.myworkdayjobs.com/External/job/Boston-MA/Data-Engineer_JR-1234', 'https://acme.wd5.myworkdayjobs.com/External/job/Boston-MA/Data-Engineer_JR-1235'],
    ['https://jobs.vendor.example/career?company=acme&career_job_req_id=5', 'https://jobs.vendor.example/career?company=globex&career_job_req_id=5'],
  ];
  for (const [a, b] of different) assert.notEqual(linkKey(a), linkKey(b), `${a} is not ${b}`);
  assert.equal(linkKey(undefined), '');
  // A leftover gh_jid is not the posting `check` asks about; on the company's own page it is.
  assert.equal(detectPosting('https://acme.jobs.personio.com/job/1234?gh_jid=77'), null);
  assert.equal(detectPosting('https://acme.example/careers?gh_jid=77').id, '77');
});

test('titleKey matches one role re-listed, never two openings', () => {
  assert.equal(titleKey('Sr. Backend Engineer (m/w/d)'), titleKey('Senior Backend Engineer'));
  assert.equal(titleKey('Backend Engineer, Payments'), titleKey('Payments - Backend Engineer'));
  assert.notEqual(titleKey('Backend Engineer - Berlin'), titleKey('Backend Engineer - Munich'));
  assert.notEqual(titleKey('Senior Backend Engineer'), titleKey('Staff Backend Engineer'));
  assert.notEqual(titleKey('Engineer (UK/US)'), titleKey('Engineer'));
});

function workspace(pipeline, seen) {
  const dir = mkdtempSync(join(tmpdir(), 'ja-check-'));
  const files = { pipeline: join(dir, 'pipeline.md'), seen: join(dir, 'seen.json') };
  if (pipeline !== undefined) writeFileSync(files.pipeline, pipeline);
  if (seen !== undefined) writeFileSync(files.seen, JSON.stringify(seen));
  return files;
}

const PIPELINE = `# Pipeline

## Scan 2026-10-01

- [ ] **Acme Robotics** — [Senior Backend Engineer](https://boards.greenhouse.io/acme/jobs/111) · Remote · posted 2026-09-30
- [x] **Acme Robotics** — [Senior Backend Engineer - Berlin](https://boards.greenhouse.io/acme/jobs/112) · Berlin

## Scan 2026-11-20

- [ ] **Acme Robotics** — [Sr. Backend Engineer](https://boards.greenhouse.io/acme/jobs/222) · Remote
- [ ] **Globex** — [Senior Backend Engineer](https://jobs.lever.co/globex/abc) · Remote
`;

test('history counts earlier sightings of the company and role, and flags a repost', () => {
  const history = readHistory(workspace(PIPELINE, ['gh:acme:111', 'gh:acme:222']));
  const result = { url: 'https://boards.greenhouse.io/acme/jobs/333', key: 'gh:333', ats: 'greenhouse', board: 'acme', title: 'Senior Backend Engineer', company: 'Acme Robotics' };
  const h = historyFor(result, history, NOW);
  assert.equal(h.posting_seen, false);
  assert.equal(h.sightings, 2, 'the Berlin opening and the other company are different roles');
  assert.equal(h.first_seen, '2026-10-01');
  assert.equal(h.other_link_count, 2);
  assert.equal(h.other_links[0].url, 'https://boards.greenhouse.io/acme/jobs/222', 'newest first');
  assert.equal(h.repost, true);
  assert.match(historyLine(h, 'open'), /seen 2 times before.*Possible repost/);
});

test('history: links first seen the same day are concurrent openings, not a repost', () => {
  const pipeline = `## Scan 2026-11-20\n\n- [ ] **Acme** — [Data Engineer](https://boards.greenhouse.io/acme/jobs/1) · Paris\n- [ ] **Acme** — [Data Engineer](https://boards.greenhouse.io/acme/jobs/2) · Lyon\n`;
  const history = readHistory(workspace(pipeline));
  const h = historyFor({ url: 'https://boards.greenhouse.io/acme/jobs/1', key: 'gh:1', ats: 'greenhouse', board: 'acme', title: 'Data Engineer', company: 'Acme' }, history, NOW);
  assert.equal(h.posting_seen, true);
  assert.equal(h.repost, false);
  assert.equal(h.concurrent, true);
});

test('history: no files is "no history"; a closed posting gets its title from the earlier scan', () => {
  assert.equal(readHistory(workspace()), null);
  assert.equal(historyLine(historyFor({ url: 'https://boards.greenhouse.io/acme/jobs/1' }, null)), 'no history (no earlier scans in this workspace)');
  const history = readHistory(workspace(PIPELINE));
  const r = withHistory({ url: 'https://boards.greenhouse.io/acme/jobs/222', key: 'gh:222', ats: 'greenhouse', board: 'acme', status: 'closed', title: '', company: 'acme', notes: [] }, history, NOW);
  assert.equal(r.title, 'Sr. Backend Engineer');
  assert.equal(r.company, 'Acme Robotics');
  assert.equal(r.history.posting_seen, true);
  assert.match(historyLine(r.history, 'closed'), /Another link for this role to check: https:\/\/boards\.greenhouse\.io\/acme\/jobs\/111/);
  const unseen = historyFor({ url: 'https://jobs.lever.co/other/x', key: 'lv:x', title: 'Chef', company: 'Bistro' }, history, NOW);
  assert.equal(historyLine(unseen), 'no history (not in earlier scans)');
});

test('formatCheck prints the status first and strips nothing it needs', () => {
  const text = formatCheck({ status: 'open', title: 'Designer', company: 'Acme', reason: 'Ashby lists the posting', location: 'Remote', posted: '2026-10-01', updated: '', age_days: 68, age_from: 'posted', canonical_url: 'https://jobs.ashbyhq.com/acme/1', notes: [], history: null, next: '' }, { maxAgeDays: 30 });
  assert.match(text, /^OPEN · Designer · Acme/);
  assert.match(text, /68 days ago, older than your scan's 30-day limit/);
  assert.match(text, /no history/);
});

test('the command answers for every link it is given', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-check-'));
  const fake = `data:text/javascript,${encodeURIComponent('globalThis.fetch=async(u)=>new Response(JSON.stringify({state:"published",title:"Role"}),{status:u.includes("GONE")?404:200,headers:{"content-type":"application/json"}})')}`;
  const run = (...args) => spawnSync(process.execPath, ['--import', fake, join(PKG_ROOT, 'scripts', 'check.mjs'), ...args], { encoding: 'utf8', cwd: ws, env: { ...process.env, JOB_AGENT_HOME: ws } });
  const [open, gone] = ['https://apply.workable.com/acme/j/A1B2C3D4E5/', 'https://apply.workable.com/acme/j/GONE123456/'];
  assert.equal(run(open).status, EXIT.open);
  const both = run(open, gone);
  assert.equal(both.status, EXIT.closed, 'one closed link among them shows in the exit code');
  assert.match(both.stdout, /^https:\S+A1B2C3D4E5\/\nOPEN · Role[^]*\n\nhttps:\S+GONE123456\/\nCLOSED/);
  assert.deepEqual(JSON.parse(run('--json', open, gone).stdout).map((r) => r.status), ['open', 'closed']);
  assert.equal(JSON.parse(run(open, '--json').stdout).status, 'open', 'one link, one object');
});

test('seen.json: scan keeps who, what, where and when; check reads it without pipeline.md', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ja-seen-'));
  const path = join(dir, 'seen.json');
  writeFileSync(path, JSON.stringify(['gh:acme:111']));
  const old = readSeen(path);
  const jobs = [
    { id: 'gh:acme:111', company: 'Acme Robotics', title: 'Senior Backend Engineer', url: 'https://boards.greenhouse.io/acme/jobs/111' },
    { id: 'gh:acme:222', company: 'Acme Robotics', title: 'Sr. Backend Engineer', url: 'https://boards.greenhouse.io/acme/jobs/222' },
    { id: 'gh:acme:222', company: 'Acme Robotics', title: 'Sr. Backend Engineer', url: 'https://boards.greenhouse.io/acme/jobs/222' },
  ];
  const list = rememberSeen(old, jobs, '2026-11-20');
  assert.deepEqual(list.map(seenId), ['gh:acme:111', 'gh:acme:222'], 'an id already there or given twice is kept once');
  assert.equal(list[0], 'gh:acme:111', 'an old bare id stays as it was');
  assert.deepEqual(list[1], { id: 'gh:acme:222', company: 'Acme Robotics', title: 'Sr. Backend Engineer', url: 'https://boards.greenhouse.io/acme/jobs/222', date: '2026-11-20' });
  writeFileSync(path, formatSeen(list));
  assert.deepEqual(readSeen(path), list, 'one entry a line still reads back');

  writeFileSync(join(dir, 'pipeline.md'), '## Scan 2026-11-20\n\n- [ ] **Acme Robotics** — [Sr. Backend Engineer](https://boards.greenhouse.io/acme/jobs/222) · Remote\n'); // the same scan's
  const history = readHistory({ seen: path, pipeline: join(dir, 'pipeline.md') });
  const h = historyFor({ url: 'https://boards.greenhouse.io/acme/jobs/333', key: 'gh:333', ats: 'greenhouse', board: 'acme', title: 'Senior Backend Engineer', company: 'Acme Robotics' }, history, NOW);
  assert.equal(h.sightings, 1);
  assert.equal(h.first_seen, '2026-11-20');
  assert.equal(historyFor({ url: 'https://boards.greenhouse.io/acme/jobs/111', key: 'gh:111', ats: 'greenhouse', board: 'acme' }, history, NOW).posting_seen, true);
});

test('seen.json: a broken file stops the scan instead of starting the history over', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ja-seen-'));
  const path = join(dir, 'seen.json');
  assert.deepEqual(readSeen(path), [], 'no file yet is an empty history');
  writeFileSync(path, '{"oops"');
  assert.throws(() => readSeen(path), /not valid JSON/);
  writeFileSync(path, '{}');
  assert.throws(() => readSeen(path), /should hold a list/);
  assert.equal(formatSeen([]), '[]\n');
});
