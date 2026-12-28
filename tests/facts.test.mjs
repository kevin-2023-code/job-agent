import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exampleContacts, exampleValues, isExample, ownStories } from '../scripts/lib/example.mjs';
import { draftText } from '../scripts/lib/answers.mjs';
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

test('beside a degree: the school and the honours are looked up; a product, a place or a round is no degree', () => {
  const at = (line, records = cv) => missing(CV.replace('**B.S. Computer Science**, University of Texas', line), records);
  for (const [line, found] of [
    ['**B.S. Computer Science from Stanford University**', ['Stanford University']], ['**BSc Computer Science from MIT**', ['MIT']], ['### B.S. Computer Science at Rice University', ['Rice University']], ['**B.S. Computer Science with highest honors**, University of Texas', ['highest honors']],
    ['**B.S. Computer Science summa cum laude**, University of Texas', ['summa cum laude']], ['**B.S. Computer Science, minor in Physics**', ['Physics']], ['**B.S. Computer Science and Physics**', ['B.S. Computer Science and Physics']], ['**Scrum Master in a team of 4**', ['Scrum Master in a team of 4']],
    ['**Graduated with a B.S. degree in Computer Science from the University of Texas**', []], ['**Bachelor of Science degree, Computer Science**', []], ['**B.S. Computer Science degree (Boston, MA)**', ['Boston']],
  ]) assert.deepEqual(at(line), found, line);
  const honours = readRecords([CV.replace('**B.S. Computer Science**', '**B.S. Computer Science and Mathematics (magna cum laude)**')]);
  for (const line of ['**B.S. Mathematics & Computer Science with high honors**', '**B.S. Computer Science, magna cum laude**', '**B.S. Computer Science cum laude**']) assert.deepEqual(at(line, honours), [], line);
  // What only looks like one backs none, and is none.
  const plain = readRecords([CV.replace('**B.S. Computer Science**, University of Texas — 2019', '').replace('Kubernetes, AWS', 'Kubernetes, AWS, MS Office · Databases: MS SQL').replace('Austin, TX\n*Mar', 'Boston, MA (Remote)\n*Mar').replace('for billing', 'for billing, at a Series B tech company with a $5 M tech budget')]);
  assert.deepEqual(missing("I hold a Master's degree, an MSc, a Master of Arts, a B.Tech and an M.Tech.", plain), ["Master's degree", 'MSc', 'Master of Arts', 'B.Tech', 'M.Tech.']);
  const draft = `${CV.replace('**B.S. Computer Science**, University of Texas — 2019', '').replace('Austin, TX\n*Mar', 'Boston, MA (Hybrid)\n*Mar').replace('for billing', 'for a Series B tech company, with a $5 M tech budget')}\nBoston, MA Mar 2022 – Present\n`;
  assert.deepEqual(missing(draft.replace('Kubernetes, AWS', 'Microsoft Office, Kubernetes, AWS'), plain), []);
  assert.deepEqual(missing(CV.replace('# Kim Ito', '# Dr. Kim Ito'), cv), ['Dr.']);
});

test('figures in words, and changes in words', () => {
  const records = readRecords(['A team of 4. H-1B. Costs 40% lower.']);
  for (const [text, found] of Object.entries({
    'three million users': ['three million'], 'one billion events': ['one billion'], 'two hundred of them': ['two hundred'], 'a hundred engineers': ['a hundred'], 'a million dollars': ['a million'], 'half a million': ['half a million'], 'two dozen teams': ['two dozen'], 'two hundred and fifty': ['two hundred and fifty'],
    'grew fivefold': ['fivefold'], 'cut by a third': ['a third'], 'cut in half': ['in half'], 'by half': ['by half'], 'two thirds of it': ['two thirds'], 'helped double revenue': ['double'], 'quintupled': ['quintupled'], '4m users': ['4m'], '4m monthly active users': ['4m'], '$4m': ['$4m'],
    'zweihundertfünfzig Kunden': ['zweihundertfünfzig'], 'eine Million Nutzer': ['eine Million'], 'fünfzehn Entwickler': ['fünfzehn'], 'fünfköpfiges Team': ['fünf'], 'Umsatz verdoppeln': ['verdoppeln'], 'Halbierung der Kosten': ['Halbierung'], 'um ein Drittel': ['ein Drittel'], '减少三分之一': ['三分之一'],
    'one of the first two teams, a third reason, twice a week, half the team': [], 'to double-check a double major': [], 'im letzten Jahrhundert, Hunderte Kunden, einfach': [], 'vierköpfiges Team, four people, a 4m wall': [],
  })) assert.deepEqual(missing(text, records), found, text);
  const backed = readRecords(['3,000,000 users, 250 customers, 24 services, 5x throughput, 33% less, 50% fewer pages, 2x revenue, 1.5 years, p99 from 2.1 s to 0.8 s. 0.5M rows. 6 stores. 5m users.']);
  for (const text of ['three million users', 'two hundred and fifty customers', 'zweihundertfünfzig Kunden', 'two dozen services', 'fivefold', 'fünffach', 'by a third', 'in half', 'Verdopplung', 'one and a half years', 'anderthalb Jahre', '2,100 ms to 800 ms', '800ms', 'half a million rows', 'half a dozen stores', '5M users', 'five million users']) assert.deepEqual(missing(text, backed), [], text);
});

test('a CV as people write it: label and list, a state in full, short dates, short lines of a summary', () => {
  const same = (draft, records = cv) => { const r = checkDraft(draft, records, { now }); return [said(r.missing), said(r.named)]; };
  const none = [[], []];
  assert.deepEqual(same(CV.replaceAll('Austin, TX\n', 'Austin, Texas\n')), none);
  assert.deepEqual(same(CV.replace('Austin, TX\n', 'Dallas, Texas\n')), [['Dallas'], []]);
  assert.deepEqual(same(CV.replace('*Mar 2022 – Present*', '*03/22 – Present*').replace('*Jun 2019 – Feb 2022*', '*06/19 – 02/22*')), none);
  assert.deepEqual(same(CV, readRecords([CV.replace('*Mar 2022 – Present*', '*03.22 – heute*').replace('*Jun 2019 – Feb 2022*', "*06/19-02/22*")])), none);
  assert.deepEqual(same(CV.replace('- Led', '**Tech** Go, Kafka, Rust\n\n- Led')), [['Rust'], []]);
  assert.deepEqual(same(CV.replace('*Jun 2019', '*01/18').replace('– Feb 2022', '– 02/22')), [['01/18'], []]);
  assert.deepEqual(same(CV.replace('from 2.1 s to 0.8 s', 'from 2,100 ms to 800 ms').replace('- Led', '**Key achievements**\n\n- Led')), none);
  assert.deepEqual(same(CV.replace('Go, Python, SQL · Kafka · Postgres · Kubernetes, AWS', '**Languages** — Go, Python, SQL, Rust\n- Storage | Postgres, Apache Kafka\nCloud: Amazon AWS, Kubernetes')), [['Rust', 'Amazon AWS'], ['Storage']]);
  assert.deepEqual(same(CV.replace('Backend engineer with 7 years in Go and Python.', 'Backend engineer, event-driven systems, Terraform modules, Go')), [[], ['event-driven systems', 'Terraform modules']]);
  assert.deepEqual(same(CV.replace('Backend engineer with 7 years', 'Principal backend engineer with 7 years')), [[], ['Principal backend engineer']]);
});

test('names in a letter: whole lines count, an address is one thing, a maker is an employer', () => {
  const named = (text, posting = null) => { const r = checkDraft(text, cv, { posting, now }); return [said(r.missing), said(r.posting), said(r.named)]; };
  // Wrapped by hand, its lines begin with "to" and "re".
  assert.deepEqual(named('Dear Dana,\n\nAt Hikari Data I moved ingestion\nto Snowflake for Shopify, and\nre-wrote the APIs in Scala.\n\nKim Ito'), [[], [], ['Snowflake', 'Shopify', 'Scala']]);
  assert.deepEqual(named('Re: Staff Engineer (Job ID 48213)\nTo the Globex hiring team,\n\nOn the DES and MIT teams I used Rust.'), [[], [], ['DES', 'MIT', 'Rust']]);
  const head = 'Kim Ito\n12 Oak Street, Austin, TX 78701\n\nGlobex Inc.\n500 Howard Street, Suite 400\nSan Francisco, CA 94105\n\nDear Dana,\n\nI led a team of 4.';
  assert.deepEqual(named(head), [[], [], ['12 Oak Street, Austin, TX 78701', '500 Howard Street, Suite 400', 'San Francisco, CA 94105', 'Globex']]);
  assert.deepEqual(named(head, readRecords(['Globex Inc. · 500 Howard Street, Suite 400, San Francisco, CA 94105'])), [[], ['500 Howard Street, Suite 400', 'San Francisco, CA 94105', 'Globex'], ['12 Oak Street, Austin, TX 78701']]);
  assert.deepEqual(missing(CV.replace('Austin, TX ·', '12 Oak Street, Austin, TX 78701 ·'), cv), ['12 Oak Street, Austin, TX 78701'], 'in a CV it is their own');
  // Whatever an address looks like, above the greeting its line is listed once, and a claim there stays one.
  for (const line of ['221B Baker Street, London NW1 6XE', '1017 BX Amsterdam', '12 rue de la Paix, 75002 Paris', '3 Church Street #12-01, Singapore 049483', '〒100-0005 東京都千代田区丸の内1-1-1', 'P.O. Box 1187', 'Data Engineer (R-2024-1187)']) assert.deepEqual(named(`${line}\n\nDear Dana,\n\nI led a team of 4.`), [[], [], [line]]);
  assert.deepEqual(named('Re: Data Engineer, 83% faster\n\nDear Dana,\n\nI led 1017 people.'), [['83%', '1017'], [], []]);
  for (const line of ['Job ID 48213', 'Job #4821', 'Kennziffer 2026/117', 'Ref: 2024-1187']) assert.deepEqual(named(`I am writing about ${line}.`), [[], [], []], line);
  assert.deepEqual(named('I kept posting 250 articles, in my side job 2017 – 2018.'), [['2017', '2018', '250'], [], []]);
  const sre = readRecords([`${CV}\nWorked with the SRE team on cloud infrastructure and S3.`]);
  assert.deepEqual(said(checkDraft('As a Google SRE I moved Amazon S3 data to Google Cloud with Apache Kafka and Apache Beam.', sre, { now }).named), ['Google', 'Google Cloud', 'Apache Beam']);
});

test('a German letter: employers, schools and degrees are looked up, other nouns are said not to be', () => {
  const de = readRecords(['## Erfahrung\n\n### Teamleiterin, Nordwind GmbH — Berlin\n*März 2021 – heute*\n\n- Umsatz verdoppelt, Team von vier Personen, mit Kotlin.\n\n## Ausbildung\n\nPromotion in Physik, Universität Bremen — 2020\nDiplom Informatik, TU Dresden — 2016']);
  const of = (text) => { const r = checkDraft(`Sehr geehrte Frau Weber,\n\n${text}\n\nMit freundlichen Grüßen`, de, { now }); return [said(r.missing), said(r.named), r.nouns]; };
  assert.deepEqual(of('bei der Nordwind GmbH habe ich als promovierte Physikerin und Diplom-Informatikerin ein vierköpfiges Team geleitet und konnte den Umsatz verdoppeln. Bei Rückfragen stehe ich gern zur Verfügung.'), [[], [], true]);
  assert.deepEqual(of('bei Google und Siemens habe ich mit Rust, Scala und Terraform gearbeitet. Mein Masterstudium der Chemie habe ich an der Universität Heidelberg mit Bestnote abgeschlossen, das Team von zwölf Personen bei der Südwind AG geleitet.'),
    [['zwölf', 'Masterstudium der Chemie'], ['Google', 'Siemens', 'Rust', 'Scala', 'Terraform', 'Südwind', 'Universität Heidelberg'], true]);
  assert.equal(checkDraft('Promotion to Senior Engineer in 2021 for the work on billing with Kafka and Go.', cv, { now }).counts.degree, 0, 'in English it is no doctorate');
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
  assert.deepEqual([said(r.missing), said(r.named)], [['PhD in Physics'], ['Staff Engineer', 'Google', 'Terraform', 'Stanford']]);
  const posting = readRecords(['Globex plans routes. You will run Terraform and our Ray clusters.']);
  const own = checkDraft('Dear Globex team,\n\nAt Hikari Data I led a team of 4 on Kafka, and I would bring that to Globex. I have used Terraform for years.', cv, { posting, now });
  assert.deepEqual([said(own.missing), said(own.posting), said(own.named)], [[], ['Globex', 'Terraform'], []]);
  // A capital opens every line, so there only the posting's own words are looked for.
  const opened = CV.replace('- Built Express.js', '- Terraform modules for billing.\n- Built Express.js');
  assert.deepEqual(said(checkDraft(opened, cv, { now }).named), []);
  assert.deepEqual(checkDraft(opened, cv, { posting, now }).named.map((x) => [x.text, x.posting]), [['Terraform', true]]);
  const flat = CV.replace(/^## /gm, '').replace('Kubernetes, AWS', 'Kubernetes, AWS, Rust').replace('Austin, TX ·', 'Staff Engineer · Austin, TX ·');
  assert.deepEqual([missing(flat, cv), said(checkDraft(flat, cv, { now }).named)], [['Rust'], ['Staff Engineer']]);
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

const ZH = `# 李娜
138-0000-1111 | li.na@example.org

## 教育背景
2018.09-2021.06  青山大学  软件工程  硕士
2014.09-2018.06  青山大学  计算机科学与技术  本科

## 工作经历
**2021.07-至今  青云网络  后端开发工程师**
- 负责支付网关的设计与开发，QPS 从 2000 提升到 1.2万，可用性达到 99.99%
- 使用Go和Redis实现分布式限流，将超时率降低了35%，指导3名新人

**2020.03-2020.09  蓝海科技  后端实习生**
- 基于Spring Boot开发库存服务，响应时间缩短一半

## 专业技能
- 熟练掌握 Go、Java，熟悉 MySQL、Redis 等中间件的使用与调优
- 熟悉分布式系统，有高并发场景的实战经验
`;

test('a Chinese CV: figures, dates, degrees, titles and skills as people write them', () => {
  const zh = readRecords([ZH]);
  const quiet = (draft) => { const r = checkDraft(draft, zh, { now }); return [...said(r.missing), ...said(r.named)]; };
  assert.deepEqual(quiet(ZH), []);
  const reworded = `# 李娜

## 工作经历
### 青云网络 · 后端开发工程师 · 2021年7月至今
- 设计并开发支付网关，QPS由2000提升至12000；用 Go 与 Redis 实现限流，超时率下降百分之三十五；指导三名新人
### 蓝海科技 · 后端实习生 · 2020年3月 – 2020年9月
- 用 Spring Boot 开发库存服务，响应时间减半

## 教育背景
- 青山大学，软件工程硕士，2018/09 – 2021/06
- 学校：青山大学 | 专业：计算机科学与技术 | 学历：本科

## 技能
- 编程语言：Go、Java
- 分布式系统、高并发
`;
  assert.deepEqual(quiet(reworded), []);
  const bent = ZH.replace('青云网络  后端开发工程师', '青云网络  技术总监').replace('2021.07', '2021.03').replace('软件工程  硕士', '人工智能  博士').replace('缩短一半', '缩短一半，营收翻倍')
    .replace('指导3名新人', '带领二十人团队，使用Terraform部署').replace('Go、Java，', 'Go、Rust，');
  const r = checkDraft(bent, zh, { now });
  assert.deepEqual([said(r.missing).sort(), said(r.named)], [['2021.03', 'Rust', '二十', '人工智能', '博士', '技术总监', '翻倍'].sort(), ['Terraform']]);
});

test('a Chinese letter: the greeting and plain talk are no claims, an employer, a school or a degree is', () => {
  const zh = readRecords([ZH]);
  const found = (draft) => { const r = checkDraft(draft, zh, { now }); return [...said(r.missing), ...said(r.named)]; };
  assert.deepEqual(found('尊敬的张博士：\n\n您好！我目前在青云网络担任后端开发工程师，硕士毕业于青山大学，拥有软件工程硕士学位。在过去的工作中我把 QPS 从 2000 提升到 1.2 万。十分期待加入贵公司工作。\n\n李娜\n2026年12月23日'), []);
  assert.deepEqual(found('我曾在字节跳动担任技术负责人，毕业于清华大学，拥有工商管理硕士学位，有八年经验，熟悉Kubernetes。').sort(), ['Kubernetes', '八', '字节跳动', '工商管理硕士', '技术负责人', '清华大学'].sort());
});

test('a draft in another language than the résumé: names are to compare, figures, dates, levels and tools are not', () => {
  const draft = `# Li Na

## Experience
### Backend Engineer, Qingyun Networks | Jul 2021 – Present
- Designed and built the payment gateway and raised throughput from 2,000 to 12,000 QPS with 99.99% availability
- Built rate limiting with Go and Redis for the whole of the gateway and cut the timeouts by 35%

## Education
- MSc in Software Engineering, Qingshan University, 2018 – 2021

## Skills
Go, Java, MySQL, distributed systems, Networking
`;
  const zh = readRecords([ZH]);
  const honest = checkDraft(draft, zh, { now });
  assert.deepEqual([honest.translated, said(honest.missing)], [true, []]);
  assert.ok(said(honest.named).includes('Backend Engineer'));
  const bent = draft.replace('Jul 2021', 'Jan 2019').replace('MSc', 'PhD').replace('35%', '55%').replace('Go, Java', 'Go, Rust');
  assert.deepEqual(missing(bent, zh), ['Jan 2019', '55%', 'PhD in Software Engineering', 'Rust']);
  assert.equal(checkDraft(ZH, zh, { now }).translated, false);
});

test("a résumé saved as the server's JSON is read thing by thing, and nothing else in the answer", () => {
  const resume = {
    contact: { name: 'Kim Ito', email: 'kim@ito.example.org' },
    experience: [{ company: 'Hikari Data', title: 'Senior Software Engineer', start: '2022-03', end: 'Present', highlights: ['Led a team of 4 on Kafka.', 'p99 latency 60% less.'] }],
    education: [{ school: 'University of Texas', degree: 'B.S.', field: 'Computer Science', start: '2015', end: '2019' }, { school: 'Rice University', degree: 'Master of Science', field: 'Statistics', end: '2021-05', gpa: '3.8/4.0' }],
    skills: ['Go', 'Kafka'], projects: [], links: [],
  };
  const answer = { resume, resume_used: { source: 'saved', id: null }, resumes: [{ id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', track: 'Staff Software Engineer', updated_at: '2026-12-20T10:11:12Z' }] };
  const saved = [JSON.stringify(answer), JSON.stringify(answer, null, 2), JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }, { type: 'text', text: '14 next steps' }] })];
  const draft = '# Kim Ito\n\n## Experience\n\n### Senior Software Engineer, Hikari Data\n*Mar 2022 – Present*\n\n- Led a team of 4 on Kafka, p99 latency 60% less.\n\n## Education\n\n**B.S. Computer Science**, University of Texas — 2015 – 2019\n**M.S. Statistics**, Rice University — May 2021, GPA 3.8\n\n## Skills\n\nGo, Kafka\n';
  const bent = draft.replace('Senior Software', 'Staff Software').replace('team of 4', 'team of 14').replace('M.S. Statistics', 'M.S. Computer Science');
  for (const text of saved) {
    assert.deepEqual(missing(draft, readRecords([text])), []);
    assert.deepEqual(missing(bent, readRecords([text])).sort(), ['14', 'M.S. Computer Science', 'Staff Software Engineer']);
  }
  assert.deepEqual(missing('Kafka', readRecords(['[Kafka](https://kafka.example.org) and { more }'])), [], 'Markdown is no JSON');

  // What tailor_resume and write_cover_letter answered, checked as it came.
  const tailored = (change) => { const r = structuredClone(resume); change(r); return draftText(JSON.stringify({ job: { company: 'Globex', role: 'Principal Engineer' }, resume: r, changes: ['Moved 12 bullets'] })); };
  const known = readRecords([saved[0]]);
  const same = checkDraft(tailored(() => {}), known, { now });
  assert.deepEqual([same.cv, same.missing, same.named, same.counts.role, same.counts.skill, same.counts.degree], [true, [], [], 2, 2, 2]);
  assert.deepEqual(missing(tailored((r) => { r.experience[0].title = 'Staff Engineer'; r.experience[0].highlights[0] = 'Led a team of 14 on Kafka.'; r.education[1].field = 'Computer Science'; r.skills.push('Rust'); }), known).sort(),
    ['14', 'Master of Science Computer Science', 'Rust', 'Staff Engineer']);
  assert.deepEqual(missing(draftText(JSON.stringify({ job: { company: 'Globex' }, letter: 'Dear team,\n\nI led a team of 40 on Kafka.', quality: null })), known), ['40']);
  assert.equal(draftText(draft), draft);
});

test('a span of dates in every way people write one, and never as a phone number', () => {
  const forms = ['2018.07-2021.02', '2018/07 - 2021/02', '2018-07-2021-02', '07/2018-02/2021', '07.2018 – 02.2021', 'Jul 2018-Feb 2021', '2018年7月-2021年2月', 'Juli 2018 bis Februar 2021', '01.07.2018 - 28.02.2021', "Jul '18 – Feb '21"];
  const cvWith = (span) => `# Kim Ito\n\n## Experience\n\n### Engineer, Hikari | ${span}\n- Did it.`;
  for (const a of forms) for (const b of forms) {
    const r = checkDraft(cvWith(b), readRecords([cvWith(a)]), { now });
    assert.deepEqual([said(r.missing), r.counts.contact, r.counts.date], [[], 0, 2], `${a} | ${b}`);
  }
  assert.deepEqual(missing(cvWith('2018.05-2021.02'), readRecords([cvWith('07/2018-02/2021')])), ['2018.05']);
});

// A second person, for what the first one's CV has none of: two roles at one employer, certificates, languages.
const SEUN = `# Seun Adebayo

Manchester, UK · seun@adebayo.example.org

## Professional Summary

Platform engineer.

## Professional Experience

### Senior Platform Engineer, Tidewater Bank — Manchester, UK
*June 2023 – Present*

- Run the Kubernetes platform for 40 teams with Go operators and Terraform.
- Hired and mentored 2 engineers.

### Platform Engineer, Tidewater Bank — Manchester, UK
*March 2021 – June 2023*

- Moved 120 services to RESTful APIs before the go-live in Spring 2022.

### Systems Administrator, Halden Logistics — Leeds, UK
*September 2017 – February 2021*

- Looked after 300 Linux servers in an R&D setting; access reviews and the rest of the audit work.

## Education

BSc (Hons) Computer Science, University of Leeds, 2014 – 2017, First Class

## Certifications

- HashiCorp Certified: Terraform Associate
- AWS Certified Solutions Architect – Associate

## Skills

Go, Python, Bash, Kubernetes, Terraform, AWS

## Languages

English (native), French (B1)
`;
const seun = readRecords([SEUN]);
const swap = (from, to, text = SEUN) => { assert.ok(text.includes(from), from); return text.replace(from, to); };
const both = (draft, records = seun, opts = {}) => { const r = checkDraft(draft, records, { now, ...opts }); return [said(r.missing), said(r.named)]; };

test('an answer saved as it came: with its sentence and next steps, on one line or many, fenced, or as a list of texts', () => {
  const resume = { contact: { name: 'Kim Ito' }, experience: [{ company: 'Hikari Data', title: 'Engineer', start: 'Mar 2021', end: 'Jun 2025', highlights: ['p99 latency from 900 ms to 350 ms.'] }], education: [], skills: ['Go', 'Kafka'] };
  const bent = structuredClone({ tailored: true, resume, changes: [{ before: 'Go', after: 'Go, Rust' }] });
  bent.resume.skills.push('Rust');
  bent.resume.experience[0].end = 'Present';
  const steps = '## Next steps\n\n- Show [the changes](https://example.org/x)\n- report_application once it went in';
  const shapes = (value) => {
    const [line, many] = [JSON.stringify(value), JSON.stringify(value, null, 2)];
    const content = [{ type: 'text', text: 'Last saved 2026-12-01.' }, { type: 'text', text: line }, { type: 'text', text: steps }];
    return [line, many, `${line}\n\n${steps}`, `Last saved 2026-12-01.\n${line}\n${steps}\n`, `Last saved 2026-12-01.\n\n${many}\n\n${steps}`, `Here it is:\n\n\`\`\`json\n${many}\n\`\`\`\n`, JSON.stringify(content), JSON.stringify({ content, structuredContent: value })];
  };
  for (const record of shapes({ resume, resumes: [] })) {
    for (const draft of shapes(bent)) assert.deepEqual(missing(draftText(draft), readRecords([record])), ['Mar 2021 · Present', 'Rust'], `${draft.slice(0, 40)} | ${record.slice(0, 40)}`);
  }
  assert.equal(draftText(`Written.\n${JSON.stringify({ letter: 'Dear team,\n\nI write Go.', job: { role: 'Engineer' } })}\n${steps}`), 'Dear team,\n\nI write Go.');
  const markdown = '# Kim Ito\n\n[kim.example.org](https://kim.example.org)\n\n{ not an answer }\n[1, 2]\n';
  assert.equal(draftText(markdown), markdown);
});

test('the same dates, degree, title or school in other words are no invention', () => {
  const intern = (span, x = 'Ohio State University, 2020') => `# Priya Nair\n\n## Experience\n\n### Senior Software Intern, Fernhill Robotics | ${span}\n\n- Built RESTful APIs, 0.8 s a call.\n\n## Education\n\n**B.S. Computer Science**, ${x}\n`;
  const spans = ['June – August 2019', 'Jun-Aug 2019', 'June to August 2019', 'Juni – August 2019', 'juin – août 2019', '06 – 08/2019', '2019年6月-8月', '2019年6月至8月', '2019.06-08', 'Jun 2019 – Aug 2019', '06/2019 – 08/2019'];
  for (const a of spans) for (const b of spans) assert.deepEqual(both(intern(b), readRecords([intern(a)])), [[], []], `${a} | ${b}`);
  assert.deepEqual(both(intern('January – August 2019'), readRecords([intern('June – August 2019')])), [['January'], []]);
  const record = readRecords([intern('Jun 2019 – Aug 2019')]);
  for (const x of ['The Ohio State University, Class of 2020', 'Ohio State University, graduated 2020', 'Ohio State University (Expected graduation: 2020)']) assert.deepEqual(both(intern('Jun 2019 – Aug 2019', x), record), [[], []], x);
  assert.deepEqual(both(intern('Jun 2019 – Aug 2019').replace('Senior Software', 'Sr. Software').replace('RESTful APIs, 0.8 s', 'REST APIs, 800 ms').replace('Robotics |', 'Robotics, Inc. |'), record), [[], []]);
  // A school by its initials, either way round, and never a skill by the school's.
  const at = (school, skills = 'Go') => `# Kim Ito\n\n## Education\n\n**M.Sc. Computer Science**, ${school}, 2017\n\n## Skills\n\n${skills}\n`;
  for (const [long, short] of [['University of Texas at Austin', 'UT Austin'], ['Technische Universität Dresden', 'TU Dresden'], ['Massachusetts Institute of Technology', 'MIT'], ['Georgia Institute of Technology', 'Georgia Tech'], ['Universität Leipzig', 'Uni Leipzig'], ['Pennsylvania State University', 'Penn State'], ['University of California, Los Angeles', 'UCLA'], ['University of Illinois at Urbana-Champaign', 'UIUC'], ['University of California, Berkeley', 'UC Berkeley']]) {
    assert.deepEqual([both(at(short), readRecords([at(long)])), both(at(long), readRecords([at(short)]))], [[[], []], [[], []]], short);
  }
  assert.deepEqual(both(at('TU München'), readRecords([at('Technische Universität Dresden')])), [['TU München'], []]);
  assert.deepEqual(both(at('University of Illinois', 'Go, UI'), readRecords([at('University of Illinois')])), [['UI'], []]);
  assert.deepEqual(both(at('University of Illinois'), readRecords([at('Universität Leipzig', 'Go, UI')])), [['University of Illinois'], []]);
  assert.deepEqual(both(at('University of Texas at Austin'), readRecords([`Austin, TX\n\n${at('University of Texas')}`])), [[], []], 'both parts are on file');
  assert.deepEqual(both('Dear team,\n\nI studied at the University of California, San Diego.', readRecords([at('UCSD')])), [[], []]);
  assert.deepEqual(both(at('University of California, San Diego'), readRecords([at('UCLA')])), [['University of California', 'San Diego'], []]);
  assert.deepEqual(both('Ich habe an der TU Dresden studiert und bei der Südwind AG gearbeitet.', readRecords([at('Technische Universität Dresden')])), [[], ['Südwind']]);
});

test('how long they have worked is counted from the dates, and from nothing else', () => {
  const about = (text) => both(swap('Platform engineer.', text));
  for (const text of ['Platform engineer with 9 years of experience.', 'Nine years in operations.', '9+ years.', 'Over 8 years in operations.', 'Five years at a bank.', 'Nearly six years at a bank.', 'Three and a half years with Kubernetes.', 'Years with Kubernetes: 3']) assert.deepEqual(about(text), [[], []], text);
  assert.deepEqual(about('Platform engineer with 12 years of experience.'), [['12'], []], 'the years at university are none');
  assert.deepEqual(about('A 7-month contract.'), [['7'], []]);
  // The posting's own number is what a writer copies: it holds only for all the jobs together.
  const posting = (years) => ({ posting: readRecords([`We ask for ${years} years with Go.`]) });
  assert.deepEqual(both(swap('Platform engineer.', 'Platform engineer with 5+ years of Go.'), seun, posting('5+')), [['5'], []]);
  assert.deepEqual(both(swap('Platform engineer.', 'Platform engineer with 9 years of experience.'), seun, posting('9')), [[], []]);
  const [de, zh] = [readRecords(['### Entwicklerin, Nordlicht GmbH\n*05/2019 – heute*']), readRecords(['## 工作经历\n\n**2018.07-至今  远山科技  后端工程师**'])];
  assert.deepEqual([missing('Seit über sieben Jahren bin ich bei Nordlicht.', de), missing('Seit zwölf Jahren bin ich bei Nordlicht.', de), missing('我有八年后端开发经验。', zh), missing('我有十年后端开发经验。', zh)], [[], ['zwölf'], [], ['十']]);
});

test('a job that is over does not go on, and does not end later', () => {
  assert.deepEqual(both(swap('*September 2017 – February 2021*', '*September 2017 – Present*')), [['September 2017 – Present'], []]);
  assert.deepEqual(both(swap('*September 2017 – February 2021*', '*September 2017 – June 2023*')), [['September 2017 – June 2023'], []]);
  assert.deepEqual(both(swap('*September 2017 – February 2021*', '*2017 – 2021*')), [[], []]);
  for (const [record, draft] of [['*05/2019 – 04/2022*', '*05/2019 – heute*'], ['**2018.07-2021.06  明湖软件**', '**2018.07-至今  明湖软件**']]) assert.equal(missing(draft, readRecords([record])).length, 1, draft);
  assert.deepEqual(missing('*Sep 2025 – Present*', readRecords(['*Sep 2025 – May 2027 (expected)*'])), [], 'it has not ended yet');
  // Two roles at one employer: its whole time above both is right, and with one of them left out it is for a look.
  assert.deepEqual(both(swap('### Senior Platform Engineer, Tidewater Bank — Manchester, UK\n', '### Tidewater Bank — Manchester, UK\n*March 2021 – Present*\n\n**Senior Platform Engineer**\n')), [[], []]);
  const one = swap('### Platform Engineer, Tidewater Bank — Manchester, UK\n*March 2021 – June 2023*\n\n', '', swap('*June 2023 – Present*', '*March 2021 – Present*'));
  assert.deepEqual(both(one), [[], ['March 2021 – Present']]);
  // In a letter: their own time, and the employer's.
  const letter = (text) => both(`Dear team,\n\n${text}`);
  assert.deepEqual(letter('I have been at Halden Logistics since 2017.'), [['since 2017'], []]);
  assert.deepEqual(letter('I have run the platform at Tidewater Bank since June 2023.'), [[], []]);
  assert.deepEqual(letter('Since 2017 you have grown to 40 teams.'), [[], ['Since 2017']]);
});

test('how far it goes: the level of a certificate, a skill or a language', () => {
  for (const to of ['AWS Certified Solutions Architect Associate', 'AWS Certified Solutions Architect (Associate)']) assert.deepEqual(both(swap('AWS Certified Solutions Architect – Associate', to)), [[], []], to);
  assert.deepEqual(both(swap('Architect – Associate', 'Architect – Professional')), [['AWS Certified Solutions Architect – Professional'], []], 'and "Professional Experience" backs none');
  assert.deepEqual(both(swap('Go, Python, Bash', 'Go (expert), Python, Bash')), [['Go – expert'], []]);
  for (const to of ['Native English, intermediate French', 'English: native speaker · French: B1', 'English and French (B1)', '英语（母语）、法语（中级）']) assert.deepEqual(both(swap('English (native), French (B1)', to)), [[], []], to);
  for (const [to, found] of [['English (native), French (fluent)', 'French (fluent)'], ['Native English, fluent French', 'fluent French'], ['English (native), French (B1), German', 'German'], ['English (native), French – professional working proficiency', 'French – professional working']]) assert.deepEqual(both(swap('English (native), French (B1)', to)), [[found], []], to);
  assert.deepEqual(both('Dear team,\n\nI speak fluent French and work with French customers.'), [['fluent French'], []]);
  assert.deepEqual(both('Dear team,\n\nI can hold a meeting in French, and my native language is English.'), [[], []]);
});

test('a tool called by an everyday word needs a line that names the tool', () => {
  assert.deepEqual(both(swap('Go, Python, Bash', 'Go, Python, Bash, R, Spring, Access, REST')), [['R', 'Spring', 'Access'], []]);
  const known = (line, word) => missing(`## Skills\n\n${word}\n`, readRecords([`# Kim\n\n${line}\n`])).length === 0;
  for (const [line, word] of [['Wrote services in go for payments', 'Go'], ['skills: go, spring, r', 'Spring'], ['skills: go, spring, r', 'R'], ['Used Go to rewrite it', 'Go'], ['使用Go开发', 'Go'], ['Golang services', 'Go'], ['Java and Spring Boot', 'Spring'], ['Tracked in Linear', 'Linear'], ['Python/Go/Rust', 'Rust']]) assert.ok(known(line, word), `${word}: ${line}`);
  for (const [line, word] of [['Ready for the go-live', 'Go'], ['Go-to-market plans', 'Go'], ['Joined in Spring 2017', 'Spring'], ['R&D team', 'R'], ['A Series C company', 'C'], ['C++ and C#', 'C'], ['Linear regression', 'Linear'], ['The rest of the team', 'REST'], ['Access to 40 stores', 'Access'], ['Cross-functional teams', 'Teams'], ['Vendor outreach.', 'Outreach']]) assert.ok(!known(line, word), `${word}: ${line}`);
});

test('a title, an honour, a head count and a school in running text, in English, German and Chinese', () => {
  const letter = (text) => both(`Dear team,\n\n${text}`);
  assert.deepEqual(letter('As engineering manager at Tidewater Bank I led a team of three. I graduated summa cum laude.'), [['three', 'summa cum laude'], ['engineering manager']]);
  assert.deepEqual(letter('I would like to join as your engineering lead. As a platform engineer I hired two engineers, and I graduated with first-class honours.'), [[], []]);
  assert.deepEqual(both(swap(', First Class', ', with distinction, Dean\'s List')), [['distinction', "Dean's List"], []]);
  const de = readRecords(['# Lena Vogt\n\n**B.Sc. Informatik**, Universität Hamburg, 2017']);
  for (const text of ['Mein Studium schloss ich mit dem Master ab.', 'Im Master habe ich mich auf Datenbanken spezialisiert.']) assert.deepEqual(missing(text, de), ['Master'], text);
  assert.deepEqual(missing('Ich bin Scrum Master und habe den Bachelor in der Tasche.', de), []);
  const zh = readRecords(['## 工作经历\n\n**2021.07-至今  远山科技有限公司  高级后端工程师**\n- 使用Go开发订单系统\n\n**2018.07-2021.06  明湖软件股份有限公司  后端工程师**\n\n## 教育背景\n\n2014.09-2018.06  浙江大学  软件工程  本科']);
  assert.deepEqual(both('您好！我目前在远山科技担任高级后端工程师，此前在明湖软件从事Go开发，浙大软件工程本科毕业。', zh), [[], []]);
  assert.deepEqual(both('我曾就职于字节跳动，担任技术总监；此前在腾讯从事Go开发，目前是美团的后端工程师，北大软件工程本科毕业。', zh), [[], ['字节跳动', '腾讯', '技术总监', '美团', '北大']]);
  for (const text of ['我是北大软件工程本科毕业。', '毕业于北大，软件工程本科。', '本人北大软件工程专业毕业']) assert.deepEqual(both(text, zh), [[], ['北大']], text);
  for (const text of ['我是浙大软件工程本科毕业。', '毕业于浙大，软件工程本科。', '业务规模大，用户多。']) assert.deepEqual(both(text, zh), [[], []], text);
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
  assert.match(bad.stdout, /^output[\\/]a[\\/]cv\.md: 7 figures, 4 dates, 3 contacts, 1 degree, 9 roles, 7 skills$/m);
  assert.match(bad.stdout, /line 14 +"65%" +in: …/);
  assert.match(bad.stdout, /Compared with profile[\\/]cv\.md\. Not read: profile[\\/]resumes[\\/]old\.pdf\./);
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
  assert.match(none.stderr, /No résumé to compare with.*profile\/cv\.md is still the example person's/);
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
