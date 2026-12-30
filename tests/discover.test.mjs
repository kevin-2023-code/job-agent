import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, lstatSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_PROBES, addToPortalsText, companyKey, discoverBoards, findInPortals, plannedProbes, sameCompany, slugCandidates, writeToPortals,
} from '../scripts/lib/discover.mjs';
import { parseYaml } from '../scripts/lib/yaml-lite.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function withFetch(handler, fn) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    return handler(String(url), opts);
  };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}

test('slug candidates: legal forms dropped, joined and hyphenated, the brand alone', () => {
  assert.deepEqual(slugCandidates('Acme Robotics, Inc.'), ['acmerobotics', 'acme-robotics']);
  assert.deepEqual(slugCandidates('Palantir Technologies'), ['palantirtechnologies', 'palantir', 'palantir-technologies']);
  assert.deepEqual(slugCandidates('The Trade Desk'), ['thetradedesk', 'tradedesk', 'trade-desk']);
  assert.deepEqual(slugCandidates('Zürich Labs GmbH'), ['zurichlabs', 'zurich', 'zurich-labs']);
  assert.deepEqual(slugCandidates("O'Neil & Sons LLC"), ['oneilsons', 'oneil-sons']);
  assert.deepEqual(slugCandidates('Stripe'), ['stripe']);
  assert.deepEqual(slugCandidates('  '), []);
});

test('one company however it is written', () => {
  assert.ok(sameCompany('Stripe, Inc.', 'STRIPE'));
  assert.ok(sameCompany('Palantir Technologies', 'palantir'));
  assert.ok(sameCompany('The Trade Desk', 'Trade Desk'));
  assert.ok(!sameCompany('Scale', 'Scale AI'));
  assert.ok(!sameCompany('', ''));
  assert.equal(companyKey('Globex Corp.'), 'globex');
});

test('the probe plan stays within the request cap and tries a camel-case name on Ashby', () => {
  const big = plannedProbes('The Palantir Technologies Group');
  assert.ok(big.probes.length <= MAX_PROBES);
  assert.equal(big.probes.length, MAX_PROBES);
  const camel = plannedProbes('DeepL SE');
  assert.deepEqual(camel.slugs, ['deepl']);
  assert.deepEqual(camel.probes.at(-1), { ats: 'ashby', slug: 'DeepL' });
  assert.equal(plannedProbes('Acme Robotics').probes.some((p) => p.slug === 'AcmeRobotics'), false, 'capitals only at word starts: no extra try');
  assert.deepEqual(plannedProbes('Acme', 'acme-eu').slugs, ['acme-eu']);
  assert.equal(plannedProbes('Acme', 'acme_eu').probes.some((p) => p.ats === 'recruitee'), false, 'not a name a web address can hold');
});

test('discoverBoards reports the boards that answer and picks the biggest', async () => {
  await withFetch((url) => {
    if (url === 'https://boards-api.greenhouse.io/v1/boards/acmerobotics/jobs') {
      return json({ jobs: [
        { title: 'Senior Backend Engineer', location: { name: 'Remote' }, first_published: '2026-12-01T00:00:00Z' },
        { title: 'Recruiter', location: { name: 'New York' } },
        { title: 'Platform Engineer', location: { name: 'Remote' } },
      ] });
    }
    if (url === 'https://api.lever.co/v0/postings/acme-robotics?mode=json') return json([{ text: 'Mechanical Engineer', categories: { location: 'Austin' } }]);
    if (url === 'https://api.lever.co/v0/postings/acmerobotics?mode=json') return json([]);
    if (url.startsWith('https://api.smartrecruiters.com/')) return json({ totalFound: 0, content: [] });
    if (url.startsWith('https://api.ashbyhq.com/posting-api/job-board/acme-robotics')) return json({}, 500);
    if (url === 'https://acmerobotics.recruitee.com/api/offers/') return new Response(null, { status: 302, headers: { location: 'https://recruitee.com/' } });
    return json({}, 404);
  }, async (calls) => {
    const r = await discoverBoards('Acme Robotics, Inc.', { filters: { title_include: ['engineer'], title_exclude: ['recruiter'] }, now: new Date('2026-12-08T00:00:00Z') });
    assert.equal(r.best.ats, 'greenhouse');
    assert.equal(r.best.slug, 'acmerobotics');
    assert.equal(r.best.count, 3);
    assert.equal(r.best.matching, 2);
    assert.deepEqual(r.best.titles, ['Senior Backend Engineer', 'Recruiter', 'Platform Engineer']);
    assert.deepEqual(r.boards.map((b) => `${b.ats}/${b.slug}`), ['greenhouse/acmerobotics', 'lever/acme-robotics']);
    assert.deepEqual(r.empty.map((b) => `${b.ats}/${b.slug}`), ['lever/acmerobotics'], 'an empty board exists');
    assert.ok(!r.boards.concat(r.empty).some((b) => b.ats === 'smartrecruiters'), 'an empty SmartRecruiters answer proves nothing');
    assert.deepEqual(r.errors.map((b) => `${b.ats}/${b.slug}`), ['ashby/acme-robotics'], "an address that leads to the vendor's own site is no board, not an error");
    assert.ok(calls.length <= MAX_PROBES);
    assert.equal(calls.length, 12, 'two names on six systems');
    for (const c of calls) {
      assert.equal(c.opts.headers['user-agent'], 'job-agent');
      assert.ok(c.opts.signal, 'every request has a deadline');
    }
  });
});

test('discoverBoards: a timeout or a network error on one board leaves the others', async () => {
  await withFetch((url, opts) => {
    if (url.startsWith('https://boards-api.greenhouse.io/')) return json({ jobs: [{ title: 'Engineer' }] });
    if (url.startsWith('https://api.lever.co/')) throw new TypeError('fetch failed');
    if (url.startsWith('https://api.ashbyhq.com/')) {
      return new Promise((resolve, reject) => {
        const hold = setTimeout(() => reject(new Error('the deadline never fired')), 5000);
        opts.signal.addEventListener('abort', () => { clearTimeout(hold); reject(opts.signal.reason); });
      });
    }
    return json({}, 404);
  }, async () => {
    const r = await discoverBoards('Stripe', { timeoutMs: 20 });
    assert.equal(r.best.ats, 'greenhouse');
    assert.deepEqual(r.errors.map((e) => e.ats).sort(), ['ashby', 'lever']);
    assert.match(r.errors.find((e) => e.ats === 'ashby').error, /no answer within/);
  });
});

test('discoverBoards: Workable is guessed at last, one name at a time, and not when a board is surely theirs', async () => {
  const workable = (calls) => calls.map((c) => c.url).filter((u) => u.includes('workable')).map((u) => u.split('/').at(-1));
  const run = (handler, opts) => withFetch((url) => handler(url) ?? json({}, 404), async (calls) => ({ r: await discoverBoards('Acme Robotics Labs', opts), names: workable(calls), last: calls.at(-1).url }));
  const roles = (n) => Array.from({ length: n }, (_, i) => ({ title: `Engineer ${i}`, shortcode: `A${i}` }));

  const sure = await run((url) => (url.includes('greenhouse.io/v1/boards/acmerobotics/') ? json({ jobs: roles(6) }) : null));
  assert.deepEqual([sure.r.best.ats, sure.names], ['greenhouse', []]);
  const small = await run((url) => (url.includes('greenhouse.io/v1/boards/acmerobotics/') ? json({ jobs: roles(5) }) : url.endsWith('/accounts/acmerobotics') ? json({ jobs: roles(9) }) : null));
  assert.deepEqual([small.r.best.ats, small.names], ['workable', ['acmeroboticslabs', 'acmerobotics']], 'five roles may be a namesake; the first board found ends the guessing');
  assert.ok(small.last.includes('workable'));
  const limited = await run((url) => (url.includes('workable') ? new Response('slow down', { status: 429 }) : null));
  assert.deepEqual([limited.names, limited.r.errors.map((e) => e.error)], [['acmeroboticslabs'], ['too many requests just now (HTTP 429)']]);
  const named = await run((url) => (url.includes('greenhouse.io') ? json({ jobs: roles(6) }) : null), { slug: 'acme-eu' });
  assert.deepEqual(named.names, ['acme-eu'], 'a board name from a job link is asked everywhere');
});

test('discoverBoards: Lever keeps some boards on a European host', async () => {
  await withFetch((url) => (url === 'https://api.eu.lever.co/v0/postings/acme?mode=json' ? json([{ text: 'Engineer' }]) : json({}, 404)), async () => {
    const { best } = await discoverBoards('Acme');
    assert.deepEqual([best.ats, best.slug, best.count], ['lever', 'acme', 1]);
  });
});

test('discoverBoards: nothing answers, nothing found', async () => {
  await withFetch(() => json({}, 404), async () => {
    const r = await discoverBoards('Initech');
    assert.equal(r.best, null);
    assert.equal(r.boards.length, 0);
  });
});

const PORTALS = `# Job boards to scan.

filters:
  title_include:
    - engineer
  max_age_days: 30

companies:
  - { name: Stripe,     ats: greenhouse, board: stripe }
  - { name: Ramp,       ats: ashby,      board: ramp }
  # - { name: Paused Co, ats: lever, board: paused }

# Notes at the end stay where they are.
`;

function tempPortals(text) {
  const file = join(mkdtempSync(join(tmpdir(), 'ja-discover-')), 'portals.yml');
  writeFileSync(file, text);
  return file;
}

test('writeToPortals appends once, in the format scan reads, and leaves every other byte', () => {
  const file = tempPortals(PORTALS);
  const entry = { name: 'Acme Robotics', ats: 'lever', board: 'acme-robotics' };
  assert.deepEqual(writeToPortals(file, entry), { written: true, already: null });
  const after = readFileSync(file, 'utf8');
  const line = '  - { name: Acme Robotics, ats: lever, board: acme-robotics }\n';
  const at = PORTALS.indexOf('  # - { name: Paused Co');
  assert.equal(after, PORTALS.slice(0, at) + line + PORTALS.slice(at));
  assert.deepEqual(parseYaml(after).companies.at(-1), entry);
  assert.deepEqual(parseYaml(after).filters, parseYaml(PORTALS).filters);

  // Again, or under another spelling of the same company or board: nothing changes.
  assert.equal(writeToPortals(file, entry).written, false);
  assert.equal(writeToPortals(file, { name: 'Acme Robotics, Inc.', ats: 'greenhouse', board: 'acmerobotics' }).written, false);
  assert.equal(writeToPortals(file, { name: 'Something Else', ats: 'lever', board: 'ACME-ROBOTICS' }).written, false);
  assert.equal(readFileSync(file, 'utf8'), after);
});

test('a portals.yml kept elsewhere stays a link, and a private one private', { skip: process.platform === 'win32' }, () => {
  const real = tempPortals(PORTALS);
  chmodSync(real, 0o600);
  const file = join(mkdtempSync(join(tmpdir(), 'ja-discover-')), 'portals.yml');
  symlinkSync(real, file);
  assert.equal(writeToPortals(file, { name: 'Acme Robotics', ats: 'lever', board: 'acme-robotics' }).written, true);
  assert.ok(lstatSync(file).isSymbolicLink());
  assert.match(readFileSync(real, 'utf8'), /\{ name: Acme Robotics, ats: lever, board: acme-robotics \}/);
  assert.equal(statSync(real).mode & 0o777, 0o600);
});

test('addToPortalsText handles an empty list, no list, a block list, CRLF and no final newline', () => {
  const entry = { name: 'Acme', ats: 'greenhouse', board: 'acme' };
  const line = '  - { name: Acme, ats: greenhouse, board: acme }';

  assert.equal(addToPortalsText('filters: {}\ncompanies: []  # none yet\n', entry), `filters: {}\ncompanies: # none yet\n${line}\n`);
  assert.equal(addToPortalsText('filters:\n  max_age_days: 30\n', entry), `filters:\n  max_age_days: 30\n\ncompanies:\n${line}\n`);
  assert.equal(addToPortalsText('', entry), `companies:\n${line}\n`);

  const block = 'companies:\n  - name: Stripe\n    ats: greenhouse\n    board: stripe\nfilters:\n  max_age_days: 30\n';
  const out = addToPortalsText(block, entry);
  assert.equal(out, `companies:\n  - name: Stripe\n    ats: greenhouse\n    board: stripe\n${line}\nfilters:\n  max_age_days: 30\n`);
  assert.deepEqual(parseYaml(out).companies, [{ name: 'Stripe', ats: 'greenhouse', board: 'stripe' }, entry]);

  const flush = 'companies:\n- { name: Stripe, ats: greenhouse, board: stripe }\n';
  assert.equal(addToPortalsText(flush, entry), `${flush}- { name: Acme, ats: greenhouse, board: acme }\n`);

  const crlf = 'companies:\r\n  - { name: Stripe, ats: greenhouse, board: stripe }\r\n';
  assert.equal(addToPortalsText(crlf, entry), `${crlf}${line}\r\n`);
  assert.equal(addToPortalsText('companies:\r\n  - { name: Stripe, ats: greenhouse, board: stripe }', entry), `${crlf}${line}`);

  assert.throws(() => addToPortalsText('companies: [{ name: Stripe, ats: greenhouse, board: stripe }]\n', entry), /one line/);
});

test('a name that YAML would misread is quoted, and reads back as written', () => {
  const file = tempPortals('companies:\n');
  for (const [i, name] of ['Yes', '1984', "Ben & Jerry's", 'Acme: The Company', 'A "quoted" co'].entries()) {
    const entry = { name, ats: 'greenhouse', board: `board${i}` };
    assert.equal(writeToPortals(file, entry).written, true, name);
  }
  const names = parseYaml(readFileSync(file, 'utf8')).companies.map((c) => c.name);
  assert.deepEqual(names, ['Yes', '1984', "Ben & Jerry's", 'Acme: The Company', "A 'quoted' co"]);
});

test('a small board is written with a comment to verify it', () => {
  const file = tempPortals(PORTALS);
  writeToPortals(file, { name: 'Tiny', ats: 'ashby', board: 'tiny' }, 'verify: only 2 open roles');
  assert.match(readFileSync(file, 'utf8'), /- \{ name: Tiny, ats: ashby, board: tiny \} {2}# verify: only 2 open roles\n/);
  assert.deepEqual(parseYaml(readFileSync(file, 'utf8')).companies.at(-1), { name: 'Tiny', ats: 'ashby', board: 'tiny' });
});

test('findInPortals matches the company or the board', () => {
  const portals = parseYaml(PORTALS);
  assert.equal(findInPortals(portals, { name: 'Stripe, Inc.', ats: 'lever', board: 'stripe-eu' }).name, 'Stripe');
  assert.equal(findInPortals(portals, { name: 'Other', ats: 'ashby', board: 'RAMP' }).name, 'Ramp');
  assert.equal(findInPortals(portals, { name: 'Paused Co', ats: 'lever', board: 'paused' }), null, 'a commented-out line is not an entry');
});
