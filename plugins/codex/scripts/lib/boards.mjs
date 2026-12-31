// Public job board APIs. BOARDS says where each system's board is and how to read its answer;
// FETCHERS turn a company from portals.yml into normalized postings:
// { id, company, title, location, url, posted, remote, salary }

import { failure, isTimeout } from './net.mjs';
import { isRemote } from './remote.mjs';

const UA = { 'user-agent': 'job-agent (+https://github.com/topics/job-agent)' };
const TIMEOUT_MS = 30_000; // some boards are one answer of tens of megabytes
const HICCUP = new Set([408, 500, 502, 503, 504]);
// "Too many requests" lasts longer than a hiccup (Workable's about twenty seconds), so it is waited
// out in steps, once a run for each system: these times the usual wait.
const LIMIT_WAITS = [1, 4, 10];
const stillLimited = new Set();
// A vendor that left a board without an answer, twice, is not waited for on its other boards.
const silent = new Set();

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// One board answer, with a deadline and one more try after a hiccup: a board that hangs or
// stumbles must not hold up the rest of a daily run. `until`: when the run is to be over.
async function getJson(url, { timeoutMs = TIMEOUT_MS, waitMs = 1500, until = Infinity } = {}) {
  const host = new URL(url).hostname;
  const vendor = host.split('.').slice(-2).join('.');
  for (let attempt = 0; ; attempt++) {
    const left = until - Date.now();
    if (left <= 0) throw Object.assign(new Error('not read: the scan ran out of time'), { late: true });
    if (!attempt && silent.has(vendor)) throw Object.assign(new Error(`not read: ${vendor} doesn't answer just now`), { host, late: true });
    let err;
    let after = 0;
    let answered = false; // a long answer may run out of time as well
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(Math.min(timeoutMs, left)) });
      answered = true;
      silent.delete(vendor);
      if (res.ok) return await res.json();
      err = Object.assign(new Error(`HTTP ${res.status} for ${url}`), { status: res.status });
      after = Number(res.headers.get('retry-after')) || 0;
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(`an answer that is not a job board from ${url}`);
      const late = isTimeout(e);
      err = Object.assign(new Error(`${failure(e, Math.min(timeoutMs, left))} from ${host}`), { host, late });
      if (late && attempt && !answered) silent.add(vendor);
    }
    const limited = err.status === 429;
    const waits = limited ? (stillLimited.has(host) ? [] : LIMIT_WAITS) : !err.status || HICCUP.has(err.status) ? [1] : [];
    if (attempt >= waits.length || after > 30) {
      if (limited) stillLimited.add(host);
      throw err;
    }
    const ms = Math.max(after * 1000, waits[attempt] * waitMs);
    if (Date.now() + ms >= until) throw err;
    await sleep(ms);
  }
}

// Workable counts the requests for all its customers' boards together: they go one at a time.
let queue = Promise.resolve();
function inTurn(ask) {
  const turn = queue.then(ask);
  queue = turn.catch(() => {});
  return turn;
}

const iso = (v) => {
  if (v == null || v === '') return '';
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};
// Text from a board, safe to print and to write in a list: no control characters.
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
const web = (v) => (typeof v === 'string' && /^https?:\/\/\S+$/.test(v) ? v : ''); // a company's own page may have no https
const arr = (v) => (Array.isArray(v) ? v : []);
const places = (list) => [...new Set(arr(list).map(clean).filter(Boolean))].join(' • ');
const line = (...parts) => [...new Set(parts.map(clean).filter(Boolean))].join(', ');
const regions = new Intl.DisplayNames(['en'], { type: 'region' });
// "de" is "Germany", so a filter for the country finds it; anything else stays as written.
const country = (v) => { const c = clean(v); try { return /^[a-z]{2}$/i.test(c) ? regions.of(c.toUpperCase()) : c; } catch { return c; } };

// --- pay, as the board states it -------------------------------------------------------------

const PER = { hour: ' per hour', day: ' per day', week: ' per week', month: ' per month', year: '' };
export function payRange({ min, max, currency, per } = {}) {
  const num = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : 0; };
  const [lo, hi] = [num(min), num(max)];
  if (!lo && !hi) return '';
  const code = clean(currency).toUpperCase();
  const money = (n) => `${code ? `${code} ` : ''}${n.toLocaleString('en-US')}`;
  const amount = lo && hi && lo !== hi ? `${money(Math.min(lo, hi))}–${Math.max(lo, hi).toLocaleString('en-US')}`
    : lo && hi ? money(lo) : lo ? `from ${money(lo)}` : `up to ${money(hi)}`;
  // A period this list doesn't know is shown in the board's own word, never guessed.
  const period = clean(per);
  return amount + (PER[period] ?? (period ? ` (${period})` : ''));
}

const MONEY = /(?:[$€£¥₹]|\b(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|SGD|INR|JPY|PLN|SEK|NOK|DKK)\b)\s?\d|\d(?:[\d.,]*\d)?\s?k?\s?(?:[€£]|\b(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|SGD|INR|JPY|PLN|SEK|NOK|DKK)\b)/i;
const PAY_WORD = /\b(?:salary|salaries|base|pay|compensation|wage|rate|ote|earnings)\b/i;
const EXTRA = /\b(?:bonus|stipend|allowance|equity|reimburse\w*|budget|401\(?k\)?|referral)\b/i;
// A pay section written as prose: its first sentence with an amount, in the employer's words. A
// bonus or a stipend is not the pay, unless the sentence says it is part of it. The section is a few
// lines; the limit keeps a board's megabyte of digits from holding the scan for minutes.
export function paySentence(text) {
  const hit = String(text ?? '').slice(0, 4000).split(/(?<=[.!?])\s+(?=[\p{Lu}\d$€£¥])|[\r\n•]+/u).map(clean)
    .find((s) => MONEY.test(s) && (PAY_WORD.test(s) || !EXTRA.test(s))) ?? '';
  return hit.length <= 160 ? hit : `${hit.slice(0, 160).replace(/\s+\S*$/, '')}…`;
}

const leverPay = (x) => {
  const r = x.salaryRange;
  const interval = clean(r?.interval); // "per-year-salary", "per-hour-wage", "bi-week-salary"
  return payRange({ ...r, per: /^per-(hour|day|week|month|year)-/.exec(interval)?.[1] ?? interval }) || paySentence(x.salaryDescriptionPlain);
};

// --- the boards ------------------------------------------------------------------------------

// The job systems the commands know, in the order they are named in. `prefix` starts a posting's id in
// data/seen.json, its links are on `domain`, and `rank` is the system's turn when `discover` looks for a
// company's board, the likeliest first. `read` returns the postings of one answer, each with the vendor's
// own id as `key`, or null when the answer is not a board.
// A new one also needs its links (links.mjs) and its own question (liveness.mjs): a test asks for both.
export const BOARDS = {
  greenhouse: {
    name: 'Greenhouse', prefix: 'gh', domain: 'greenhouse.io', rank: 1,
    url: (b) => `https://boards-api.greenhouse.io/v1/boards/${b}/jobs`,
    read: (j, board) => (Array.isArray(j?.jobs) ? j.jobs.map((x) => {
      const [title, location] = [clean(x?.title), clean(x?.location?.name)];
      return { key: x?.id, title, location, url: web(x?.absolute_url) || `https://boards.greenhouse.io/${board}/jobs/${x?.id}`, posted: iso(x?.first_published ?? x?.updated_at), remote: isRemote({ location, title }), salary: '' };
    }) : null),
  },
  lever: {
    name: 'Lever', prefix: 'lv', domain: 'lever.co', rank: 3,
    url: (b) => `https://api.lever.co/v0/postings/${b}?mode=json`,
    // Its European customers' boards are on a host of their own.
    elsewhere: (url) => url.replace('api.lever.co', 'api.eu.lever.co'),
    read: (j, board) => (Array.isArray(j) ? j.map((x) => {
      const title = clean(x?.text);
      const location = places(x?.categories?.allLocations) || clean(x?.categories?.location);
      return { key: x?.id, title, location, url: web(x?.hostedUrl) || `https://jobs.lever.co/${board}/${x?.id}`, posted: iso(x?.createdAt), remote: isRemote({ workplace: x?.workplaceType, location, title }), salary: leverPay(x ?? {}) };
    }) : null),
  },
  ashby: {
    name: 'Ashby', prefix: 'ab', domain: 'ashbyhq.com', rank: 2,
    slow: true,
    url: (b) => `https://api.ashbyhq.com/posting-api/job-board/${b}?includeCompensation=true`,
    read: (j, board) => (Array.isArray(j?.jobs) ? j.jobs.filter((x) => x?.isListed !== false).map((x) => {
      const title = clean(x?.title);
      const location = places([x?.location, ...arr(x?.secondaryLocations).map((s) => s?.location)]);
      return {
        key: x?.id, title, location, url: web(x?.jobUrl) || `https://jobs.ashbyhq.com/${board}/${x?.id}`, posted: iso(x?.publishedAt),
        remote: isRemote({ workplace: x?.workplaceType, flag: x?.isRemote, location, title }),
        salary: clean(x?.compensation?.scrapeableCompensationSalarySummary),
      };
    }) : null),
  },
  smartrecruiters: {
    name: 'SmartRecruiters', prefix: 'sr', domain: 'smartrecruiters.com', rank: 5,
    // A page at a time. Its API answers an empty list for ANY name, real or not, so an empty
    // answer proves nothing.
    page: 100,
    emptyProvesNothing: true,
    total: (j) => (Number.isInteger(j?.totalFound) ? j.totalFound : null),
    url: (b, offset = 0) => `https://api.smartrecruiters.com/v1/companies/${b}/postings?limit=100&offset=${offset}`,
    read: (j, board) => (Array.isArray(j?.content) ? j.content.map((x) => {
      const l = x?.location ?? {};
      const title = clean(x?.name);
      const remote = isRemote({ workplace: l.hybrid === true ? 'hybrid' : '', flag: l.remote, title });
      const location = `${line(l.city, l.region, country(l.country))}${l.remote ? ' (Remote)' : ''}`.trim();
      return { key: x?.id, title, location, url: `https://jobs.smartrecruiters.com/${board}/${x?.id}`, posted: iso(x?.releasedDate), remote, salary: '' };
    }) : null),
  },
  workable: {
    name: 'Workable', prefix: 'wk', domain: 'workable.com', rank: 4,
    inTurn: true,
    url: (b) => `https://apply.workable.com/api/v1/widget/accounts/${b}`,
    // A role open in several places comes back once per place, under one code: one posting.
    read: (j, board) => {
      if (!Array.isArray(j?.jobs)) return null;
      const byCode = new Map();
      for (const x of j.jobs) {
        const code = clean(x?.shortcode) || (/\/j\/([A-Za-z0-9_-]+)/.exec(x?.shortlink ?? x?.url ?? '')?.[1] ?? '');
        if (!code) continue;
        const row = byCode.get(code) ?? { x, code, where: [] };
        row.where.push(line(x.city, x.state, x.country));
        byCode.set(code, row);
      }
      return [...byCode.values()].map(({ x, code, where }) => {
        const [title, location] = [clean(x.title), places(where)];
        return {
          key: code, title, location: location || (x.telecommuting ? 'Remote' : ''), url: `https://apply.workable.com/${board}/j/${code}/`,
          posted: iso(x.published_on ?? x.created_at), remote: isRemote({ workplace: x.workplace, flag: x.telecommuting, location, title }), salary: '',
        };
      });
    },
  },
  recruitee: {
    name: 'Recruitee', prefix: 'rc', domain: 'recruitee.com', rank: 6,
    ownHost: true, // each company has its own address, and an unknown one leads to the vendor's site
    url: (b) => `https://${b.toLowerCase()}.recruitee.com/api/offers/`,
    // "(Sample)" is the vendor's own demo posting on an account that never hired through it.
    read: (j, board) => (Array.isArray(j?.offers) ? j.offers.filter((x) => !/\(sample\)/i.test(x?.title ?? '')).map((x) => {
      const title = clean(x?.title);
      const all = arr(x?.locations).map((l) => line(l?.city || l?.name, l?.country));
      const location = (all.length > 1 && places(all)) || clean(x?.location) || line(x?.city, x?.country);
      const page = web(x?.careers_url) || web(x?.url);
      const slug = clean(x?.slug) || (/\/o\/([^/?#]+)/.exec(page)?.[1] ?? '');
      return {
        // The vendor's own address, which leads to the company's: `check` can ask about that one.
        key: slug || x?.id, title, location, url: slug ? `https://${board.toLowerCase()}.recruitee.com/o/${slug}` : page, posted: iso(String(x?.published_at ?? '').replace(' UTC', 'Z').replace(' ', 'T')),
        remote: isRemote({ workplace: x?.hybrid === true && x?.remote !== true ? 'hybrid' : '', flag: x?.remote, location, title }),
        salary: payRange({ ...x?.salary, per: x?.salary?.period }),
      };
    }) : null),
  },
};

const PAGES = 50;

// A company's postings. `unread` on the list: how many more its board says it has.
async function fetchBoard(ats, company, opts) {
  const spec = BOARDS[ats];
  const board = encodeURIComponent(company.board);
  let total = 0;
  const page = async (offset) => {
    const url = spec.url(board, offset);
    const answer = await (spec.inTurn ? inTurn(() => getJson(url, opts)) : getJson(url, opts)).catch((e) => {
      if (spec.elsewhere && e.status === 404) return getJson(spec.elsewhere(url), opts);
      throw e;
    });
    const jobs = spec.read(answer, board);
    if (!jobs) throw new Error(`an answer that is not a job board from ${url}`);
    total = Math.max(total, spec.total?.(answer) ?? 0);
    return jobs;
  };
  const jobs = await page(0);
  for (let last = jobs.length; spec.page && last === spec.page && jobs.length < spec.page * PAGES;) {
    const more = await page(jobs.length).catch(() => []); // what was read counts, and `unread` says the rest
    jobs.push(...more);
    last = more.length;
  }
  const list = jobs.filter((j) => j.key && j.title).map(({ key, ...job }) => ({ id: `${spec.prefix}:${company.board}:${key}`, company: company.name, ...job }));
  return Object.assign(list, { unread: Math.max(0, total - jobs.length) });
}

export const FETCHERS = Object.fromEntries(Object.keys(BOARDS).map((ats) => [ats, (company, opts) => fetchBoard(ats, company, opts)]));
