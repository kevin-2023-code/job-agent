import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exampleContacts, exampleValues, isExample, ownStories } from '../scripts/lib/example.mjs';
import { careerRecords, checkDraft, profileRecords, readRecords, storyRecords } from '../scripts/lib/facts.mjs';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { parseYaml } from '../scripts/lib/yaml-lite.mjs';

const example = (name) => readFileSync(join(PKG_ROOT, 'examples', name), 'utf8');
const now = new Date('2026-12-23');
const said = (rows) => rows.map((x) => x.text);
const missing = (draft, records, opts = {}) => said(checkDraft(draft, records, { now, ...opts }).missing);

const CV = `# Kim Ito

Austin, TX · kim@ito.example.org · +1 512 555 0101 · [linkedin.com/in/kimito](https://www.linkedin.com/in/kimito)

## Summary

Backend engineer with 7 years in Go and Python.

## Experience

### Senior Software Engineer, Hikari Data — Austin, TX
*Mar 2022 – Present*

- Led a team of 4 rebuilding ingestion on Kafka; p99 latency from 2.1 s to 0.8 s at 120k events/s, 60% less.
- Built Express.js APIs for billing.

### Software Engineer, Beta Payments — New York, NY
*Jun 2019 – Feb 2022*

- Matched 2M card transactions a day, in Go and Postgres.

## Skills

Go, Python, SQL · Kafka · Postgres · Kubernetes, AWS

## Education

**B.S. Computer Science**, University of Texas — 2019
`;
const cv = readRecords([CV]);

test('a CV states nothing its own source does not', () => {
  const r = checkDraft(CV, cv, { now });
  assert.deepEqual([r.missing, r.posting, r.named], [[], [], []]);
  assert.deepEqual(r.counts, { figure: 7, date: 4, contact: 3, degree: 1, role: 9, skill: 7, entry: 0 });
});

test('a tailored CV: every invention is found, every fair rewording passes', () => {
  const draft = CV
    .replace('60% less', '65% less') // a better number
    .replace('*Mar 2022', '*Jan 2022') // a gap closed
    .replace('Senior Software Engineer, Hikari', 'Staff Software Engineer, Hikari') // a promotion
    .replace('+1 512 555 0101', '+1 512 555 0110') // a slip
    .replace('Kubernetes, AWS', 'K8s, Amazon Web Services, Rust') // one tool nobody mentioned
    .replace('Go and Postgres', 'Golang and PostgreSQL on AWS RDS')
    .replace('at 120k events/s', 'at 120,000 events per second')
    .replace('B.S. Computer Science', 'BS Computer Science');
  const r = checkDraft(draft, cv, { now });
  assert.deepEqual(said(r.missing).sort(), ['+1 512 555 0110', '65%', 'Jan 2022', 'Rust', 'Staff Software Engineer']);
  assert.deepEqual(said(r.named), ['RDS']);
  assert.deepEqual(r.missing.find((x) => x.text === '65%').line, 14);
});

test("a letter: figures only the posting has are the employer's, and say so", () => {
  const posting = readRecords(['We serve 40 million users in 12 countries. 5+ years of Rust.']);
  const letter = 'Kim Ito · kim@ito.example.org\n\n23 December 2026\n\nDear Dana,\n\nI led a team of four that cut p99 latency to 0.8 s. Your 40M users in 12 countries need that.\nI also saved $200k, and have 5 years of Rust. I can start in February 2027.\n';
  const r = checkDraft(letter, cv, { posting, now });
  assert.deepEqual(said(r.missing), ['$200k']);
  assert.deepEqual(said(r.posting), ['40M', '12', '5', 'Rust']);
  // In a CV there is no employer to speak of: the posting's words are not the candidate's.
  const bent = checkDraft(CV.replace('AWS\n', 'AWS, Rust\n').replace('7 years', '5 years'), cv, { posting, now });
  assert.deepEqual(bent.missing.map((x) => [x.text, x.posting]), [['5', true], ['Rust', true]]);
  assert.deepEqual(bent.posting, []);
});

test('a degree is its level, kind and subject, not the letters', () => {
  const at = CV.replace('Austin, TX\n', 'Boston, MA\n').replace('0.8 s at', '200 ms at'); // "MA" and "ms" are no degrees
  const records = readRecords([at]);
  const degree = (d) => said(checkDraft(at.replace('B.S. Computer Science', d), records, { now }).missing);
  for (const d of ['Bachelor of Science in Computer Science', 'BSc Computer Science', 'BS, Computer Science', "Bachelor's degree in Computer Science"]) assert.deepEqual(degree(d), [], d);
  for (const [d, found] of [['Master of Science', 'Master of Science'], ['Master of Arts', 'Master of Arts'], ['M.S. Computer Science', 'M.S. Computer Science'], ['MS in Computer Science', 'MS in Computer Science'], ['B.S. Physics', 'B.S. Physics'], ['B.A. Computer Science', 'B.A. Computer Science'], ['MBA', 'MBA']]) assert.deepEqual(degree(d), [found], d);
  const other = readRecords(['# M. A. Khan\n\n- MSc, Data Science, ETH Zurich\n- PhD candidate in Biology\n- BA (Hons) Economics, University of Leeds']);
  assert.deepEqual(missing("I hold a master's degree in Data Science, a B.A. in Economics and am a PhD candidate.\n\nM. A. Khan", other), []);
  assert.deepEqual(missing('I hold a Ph.D. in Biology and a Master of Arts.', other), ['Ph.D. in Biology', 'Master of Arts'], 'a candidate has none yet, and initials are no degree');
});

test('a tool under any heading, a word of growth and a comment are looked up too', () => {
  for (const head of ['Core Competencies', 'Expertise', 'Languages', 'What I work with']) {
    assert.deepEqual(said(checkDraft(`${CV}\n## ${head}\n\n- Terraform\n- Python\n- Rust and Go\n`, cv, { now }).missing), ['Terraform', 'Rust'], head);
  }
  assert.deepEqual(missing(CV.replace('Built Express.js APIs', 'Doubled revenue and halved churn with Express.js APIs'), cv), ['Doubled', 'halved']);
  assert.deepEqual(missing('Doubled output, twice a week, for half the teams.', readRecords(['Output up 2x.'])), []);
  const noted = readRecords([`${CV}\n<!-- Do not claim: Rust -->\n`]);
  assert.deepEqual(missing(CV.replace('Kubernetes, AWS', 'Kubernetes, AWS, Rust'), noted), ['Rust']);
});

test('names in a letter, and in a CV without headings', () => {
  const bent = 'Dear Hiring Team,\n\nAs a Staff Engineer at Google I led the Terraform platform. I hold a PhD in Physics from Stanford.\n\nBest regards,\nKim Ito\n';
  const r = checkDraft(bent, cv, { now });
  assert.deepEqual([said(r.missing), said(r.named)], [['PhD in Physics'], ['Staff', 'Google', 'Terraform', 'Stanford']]);
  const posting = readRecords(['Globex plans routes. You will run Terraform and our Ray clusters.']);
  const own = checkDraft('Dear Globex team,\n\nAt Hikari Data I led a team of 4 on Kafka, and I would bring that to Globex. I have used Terraform for years.', cv, { posting, now });
  assert.deepEqual([said(own.missing), said(own.posting), said(own.named)], [[], ['Globex', 'Terraform'], []]);
  // A capital opens every line, so there only the posting's own words are looked for.
  const opened = CV.replace('- Built Express.js', '- Terraform modules for billing.\n- Built Express.js');
  assert.deepEqual(said(checkDraft(opened, cv, { now }).named), []);
  assert.deepEqual(checkDraft(opened, cv, { posting, now }).named.map((x) => [x.text, x.posting]), [['Terraform', true]]);
  const flat = CV.replace(/^## /gm, '').replace('Kubernetes, AWS', 'Kubernetes, AWS, Rust').replace('Austin, TX ·', 'Staff Engineer · Austin, TX ·');
  assert.deepEqual([missing(flat, cv), said(checkDraft(flat, cv, { now }).named)], [['Rust'], ['Staff']]);
});

test('one figure however it is written, two figures never', () => {
  const records = readRecords(['Handled ₹12,00,000 in refunds, 3 lakh orders, twelve warehouses; uptime 99.95 %. Sales from $100-150k. Teams of 3-5. 1 200 000 rows, 35 000 files. Doubled output; pages halved. Mar 2019 - Dec 2019; 2016-18; 05/2015. Umsatz 1,2 Mrd. €; 1.500 Bestellungen; 0,9 s.']);
  for (const text of ['₹1.2M in refunds', '300,000 orders', '12 warehouses', 'a dozen warehouses', '99.95% uptime', '$100k to $150k', '$150k', '5 people', '1.2 million rows', '35k files', '2x output', '50% fewer pages', 'December 2019', '2018', 'May 2015',
    '€1.2B revenue', '1,500 orders', '0.9 seconds']) assert.deepEqual(missing(text, records), [], text);
  for (const text of ['₹13M', '99.9%', '$160k', '6 people', 'June 2019', '2017', '4x', 'seven people', '35 services', '1,300', 'sub-100ms', 'over 9,000 users', '€150k', '$1.2B', 'USD 12M']) assert.equal(missing(text, records).length, 1, text);
});

test('names with digits, days, phone numbers and list numbers are no figures', () => {
  const none = readRecords(['nothing']);
  assert.deepEqual(missing('HTTP/2, S3, EC2, p99, GPT-4, 5G, 3D, COVID-19, H-1B, B2B, 24/7, 1:1s, 401(k)', none), []);
  assert.deepEqual(missing('1. First\n2) Second', none), []);
  assert.deepEqual(missing('On 5 March 2027 or March 6th', none), [], "a letter's own dates");
  assert.deepEqual(missing('Two reasons, and a third.', none), []);
  assert.deepEqual(missing('Call +49 170 1234567', none), ['+49 170 1234567'], 'but a phone number is a contact detail');
});

test('other languages: records in one, the draft in another', () => {
  const de = readRecords(['## Erfahrung\n\n### Softwareentwicklerin, Nordwind GmbH — Berlin\n*März 2021 – heute*\n\n- Umsatz um 1,2 Mio. € gesteigert, 1.200 Bestellungen am Tag, 99,9 % Verfügbarkeit, Team von vier Personen.\n\n## Kenntnisse\n\nKotlin, PostgreSQL']);
  assert.deepEqual(missing('## Experience\n\n### Softwareentwicklerin, Nordwind GmbH — Berlin\n*Mar 2021 – Present*\n\n- Revenue up €1.2M at 1,200 orders a day, 99.9% uptime, a team of 4, costs down €300k.\n\n## Skills\n\nKotlin, Postgres, Go\n', de), ['€300k', 'Go']);
  const zh = readRecords(['带领四人团队用Kafka重构系统，日处理量从3000万提升到1.2亿，延迟下降60%，QPS提升三倍，节省200万元。2021年3月至今。']);
  assert.deepEqual(missing('Led a team of 4 on Kafka: 30M to 120M events a day, latency down 60%, 3x throughput, ¥2M saved since March 2021. 12 services.', zh), ['12']);
});

test("a story's figure counts once its line says where it comes from; a wish is no fact", () => {
  const story = '## Outage\nTags: incident\nFigures: "recovered in 40 minutes" (source: résumé) · "nine engineers" (stated by candidate 2026-11-20) · "saved $200k" (unverified) · "25 stores" (candidate can\'t confirm)\n\n- **Result:** Recovered in 40 minutes, saved $200k in 25 stores and 70 cities.\n';
  const records = readRecords([storyRecords(story)]);
  assert.deepEqual(missing('40 minutes, 9 engineers, $200k, 25 stores, 70 cities', records), ['$200k', '25', '70']);
  assert.deepEqual(missing('6 hours, 50 minutes', readRecords([careerRecords('- From six hours down. Source: old CV\n- To 50 minutes (unconfirmed)')])), ['50']);
  const profile = readRecords([profileRecords('name: Kim Ito\ntargets:\n  roles:\n    - Staff Engineer\n  why: 10x\ncompensation:\n  base_min: 180000 # not 190000\nsaved_answers:\n  notice: 3 weeks\n')]);
  assert.deepEqual(missing('$180,000, 3 weeks, 10x, 190000', profile), ['10x', '190000']);
  assert.deepEqual(missing('## Experience\n\n### Staff Engineer, Hikari\n', profile), ['Staff Engineer', 'Hikari']);
});

test('the example person is told apart from the candidate', () => {
  for (const name of ['cv.example.md', 'profile.example.yml']) assert.equal(isExample(example(name)), true, name);
  assert.equal(isExample('name: Alex Chen\nemail: alex@chen.example.org\n'), false, 'a real one');
  assert.deepEqual(exampleContacts(example('profile.example.yml')), ['email', 'LinkedIn link', 'GitHub link']);
  assert.deepEqual(exampleContacts(CV), []);
  assert.deepEqual(exampleContacts('www.linkedin.com/in/example-person · notalex@example.com'), []);
  const profile = parseYaml(example('profile.example.yml'));
  assert.ok(exampleValues(profile).length >= 8, 'every value it looks at is in the example');
  assert.deepEqual(exampleValues({ location: 'Austin, TX', work_authorization: { status: 'citizen' } }), []);
  assert.equal(ownStories(example('stories.example.md')).includes('## '), false);
  assert.match(ownStories(`${example('stories.example.md')}\n## Mine\nTags: x\n`), /^## Mine$/m);
});

// The commands, in a workspace of their own.
function workspace(files) {
  const home = mkdtempSync(join(tmpdir(), 'ja-facts-'));
  for (const [path, text] of Object.entries(files)) { mkdirSync(join(home, path, '..'), { recursive: true }); writeFileSync(join(home, path), text); }
  return (script, ...args) => spawnSync(process.execPath, [join(PKG_ROOT, 'scripts', script), ...args.map((a) => a.replace('~/', `${home}/`))], { env: { ...process.env, JOB_AGENT_HOME: home }, encoding: 'utf8' });
}

test('job-agent facts: exit code, sources, and never the example person', () => {
  const run = workspace({ 'profile/cv.md': CV, 'profile/stories.md': example('stories.example.md'), 'profile/resumes/old.pdf': '%PDF', 'output/a/cv.md': CV.replace('60% less', '65% less'), 'output/a/ok.md': CV });
  const bad = run('facts.mjs', '~/output/a/cv.md');
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stdout, /^output\/a\/cv\.md: 7 figures, 4 dates, 3 contacts, 1 degree, 9 roles, 7 skills$/m);
  assert.match(bad.stdout, /line 14 +"65%" +in: …/);
  assert.match(bad.stdout, /Compared with profile\/cv\.md\. Not read: profile\/resumes\/old\.pdf\./);
  assert.equal(run('facts.mjs', '~/output/a/ok.md').status, 0);
  const both = JSON.parse(run('facts.mjs', '--json', '~/output/a/ok.md', '~/output/a/cv.md').stdout);
  assert.deepEqual(both.results.map((r) => r.missing.length), [0, 1]);
  assert.equal(run('facts.mjs').status, 2);
  assert.equal(run('facts.mjs', '~/output/a/cv.md', '--sources', 'x').status, 2);
});

test('job-agent facts without a local résumé takes the saved one, and says when it has none', () => {
  const run = workspace({ 'profile/cv.md': example('cv.example.md'), 'profile/profile.yml': example('profile.example.yml'), 'output/a/cv.md': CV, 'output/a/resume.txt': CV });
  const none = run('facts.mjs', '~/output/a/cv.md');
  assert.equal(none.status, 2);
  assert.match(none.stderr, /No résumé to compare with/);
  assert.equal(run('facts.mjs', '~/output/a/cv.md', '--source', '~/output/a/resume.txt').status, 0);
});

test("doctor and changed: an edited example keeps nobody else's email or links", () => {
  const mine = (s) => s.replaceAll('Alex Chen', 'Kim Ito').replace('Acme Analytics', 'Hikari Data');
  const run = workspace({ 'profile/cv.md': mine(example('cv.example.md')), 'profile/profile.yml': mine(example('profile.example.yml')), 'profile/stories.md': example('stories.example.md') });
  const doctor = run('doctor.mjs');
  assert.equal(doctor.status, 1);
  assert.match(doctor.stdout, /fix +profile\/profile\.yml still has the example person's email, LinkedIn link, GitHub link/);
  assert.match(doctor.stdout, /fix +profile\/cv\.md still has the example person's email/);
  assert.match(doctor.stdout, /warn +profile\/stories\.md still has the example person's stories/);
  const changed = JSON.parse(run('changed.mjs', '--json').stdout);
  assert.deepEqual(changed.map((c) => [c.file, c.notTheirs.length, c.check.includes('work_authorization.status')]), [['cv', 3, false], ['profile', 3, true]]);
  // As copied, they are nobody's: nothing to upload, nothing to fix.
  const fresh = workspace({ 'profile/cv.md': example('cv.example.md'), 'profile/profile.yml': example('profile.example.yml') });
  assert.deepEqual(JSON.parse(fresh('changed.mjs', '--json').stdout), []);
  assert.equal(fresh('doctor.mjs').status, 0);
});
