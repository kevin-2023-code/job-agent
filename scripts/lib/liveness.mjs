// Is a posting still open? `job-agent check` asks the ATS's own public API (never the page,
// never a browser) and answers open, closed or unknown. It is conservative on purpose: a
// wrong "closed" costs the candidate a real job, a wrong "unknown" costs one more look. So
// `closed` needs the vendor's own word: the posting endpoint answers 404 or 410, or the vendor
// marks the posting inactive. Everything short of that is `unknown`, never a guess: a posting a
// board's list leaves out may be unlisted, and open to whoever has its link.

import { existsSync, readFileSync } from 'node:fs';
import { companyKey } from './discover.mjs';
import { failure } from './net.mjs';

export const UA = 'job-agent';
export const EXIT = { open: 0, closed: 1, unknown: 2 };
export const REPOST_WINDOW_DAYS = 90;
export const SUPPORTED = 'Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Recruitee';
const TIMEOUT_MS = 10_000;
const SLOW_TIMEOUT_MS = 20_000; // Ashby's board API is slow to answer
const DAY = 86_400_000;

// One URL path segment that cannot change the path it is put into.
const SEGMENT = /^(?:[A-Za-z0-9._~-]|%20){1,200}$/;
const safe = (v) => typeof v === 'string' && SEGMENT.test(v) && !v.includes('..');

const GH_HOSTS = new Set(['boards.greenhouse.io', 'boards.eu.greenhouse.io', 'job-boards.greenhouse.io', 'job-boards.eu.greenhouse.io']);
const SR_PATH = /^\/([^/]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9]+)(?:-[^/]*)?\/?$/i;
const RECRUITEE_HOST = /^([a-z0-9][a-z0-9-]*)\.recruitee\.com$/;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

// Job boards that copy other employers' postings. Their copy can stay up long after the
// employer closed the role, so it proves nothing either way.
const TLD = '(?:com|[a-z]{2}|co\\.[a-z]{2}|com\\.[a-z]{2})';
const AGGREGATOR = new RegExp(`(?:^|\\.)(linkedin\\.com|indeed\\.${TLD}|glassdoor\\.${TLD}|ziprecruiter\\.${TLD}|monster\\.${TLD}|simplyhired\\.${TLD}|careerbuilder\\.${TLD}|adzuna\\.${TLD}|dice\\.com|wellfound\\.com|angel\\.co|builtin[a-z]*\\.(?:com|org)|welcometothejungle\\.com|otta\\.com|jobright\\.ai|talent\\.com|jooble\\.org|remoteok\\.(?:com|io)|weworkremotely\\.com|himalayas\\.app|lensa\\.com|jobgether\\.com|jobspresso\\.co|web3\\.career|cryptojobslist\\.com|cryptocurrencyjobs\\.co|realworkfromanywhere\\.com|removiet\\.com|jobs\\.solana\\.com)$`, 'i');

const toUrl = (input) => {
  try { return input instanceof URL ? input : new URL(String(input ?? '').trim()); } catch { return null; }
};

export function aggregatorOf(input) {
  const u = toUrl(input);
  return u ? (AGGREGATOR.exec(u.hostname)?.[1].toLowerCase() ?? '') : '';
}

// Which ATS a link points into, and the board and posting it names. null when it is not a
// posting link on a supported ATS.
export function detectPosting(input) {
  const u = toUrl(input);
  if (!u || (u.protocol !== 'https:' && u.protocol !== 'http:')) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const parts = u.pathname.split('/').filter(Boolean);
  const path = (...want) => parts.length === want.length && want.every((w, i) => w === null || parts[i] === w);

  if (GH_HOSTS.has(host)) {
    if (path(null, 'jobs', null) && parts[0].toLowerCase() !== 'embed' && safe(parts[0]) && /^\d+$/.test(parts[2])) {
      return { ats: 'greenhouse', board: parts[0], id: parts[2] };
    }
    if (path('embed', 'job_app')) {
      const id = u.searchParams.get('token') ?? '';
      const board = u.searchParams.get('for') ?? '';
      if (/^\d+$/.test(id)) return safe(board) ? { ats: 'greenhouse', board, id } : { ats: 'greenhouse', id, host };
    }
    return null;
  }
  const lever = /^jobs\.((?:eu\.)?lever\.co)$/.exec(host);
  if (lever) {
    if ((path(null, null) || path(null, null, 'apply')) && parts[1].toLowerCase() !== 'apply' && safe(parts[0]) && safe(parts[1])) {
      return { ats: 'lever', apiHost: `api.${lever[1]}`, board: parts[0], id: parts[1] };
    }
    return null;
  }
  if (host === 'jobs.ashbyhq.com') {
    if ((path(null, null) || path(null, null, 'application')) && safe(parts[0]) && safe(parts[1])) {
      return { ats: 'ashby', board: parts[0], id: parts[1] };
    }
    return null;
  }
  if (host === 'jobs.smartrecruiters.com') {
    const m = SR_PATH.exec(u.pathname);
    if (m && safe(m[1])) return { ats: 'smartrecruiters', board: m[1], id: m[2].includes('-') ? m[2].toLowerCase() : m[2] };
    return null;
  }
  if (host === 'apply.workable.com') {
    const code = /^[A-Za-z0-9_-]{1,64}$/;
    if ((path('j', null) || path('j', null, 'apply')) && code.test(parts[1]) && parts[1] !== 'apply') return { ats: 'workable', id: parts[1] };
    const account = parts[0] ?? '';
    if (['j', 'api'].includes(account.toLowerCase()) || !safe(account)) return null;
    if ((path(null, 'j', null) || path(null, 'j', null, 'apply')) && code.test(parts[2]) && parts[2] !== 'apply') return { ats: 'workable', board: account, id: parts[2] };
    if (path(null, 'jobs', 'view', null) && code.test(parts[3])) return { ats: 'workable', board: account, id: parts[3] };
    return null;
  }
  const recruitee = RECRUITEE_HOST.exec(host);
  if (recruitee) {
    if ((path('o', null) || path('o', null, 'c', 'new')) && safe(parts[1])) return { ats: 'recruitee', board: recruitee[1], id: parts[1] };
    return null;
  }
  // A company's own careers page that embeds a posting: only the id its job system put in the link matters.
  // On a system whose links name the posting themselves (Workday, iCIMS, LinkedIn), that id is left over
  // from the link this one was copied from: asking about it would answer for another job.
  if (!/(^|\.)greenhouse\.io$/.test(host) && !NAMED.some(([site, idOf]) => site.test(host) && idOf(u))) {
    const id = u.searchParams.get('gh_jid') ?? '';
    if (/^\d+$/.test(id)) return { ats: 'greenhouse', id, host };
    const ashbyId = u.searchParams.get('ashby_jid') ?? '';
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(ashbyId)) return { ats: 'ashby', id: ashbyId, host };
  }
  return null;
}

// One posting's identity across links: the vendor plus its posting id, the same id
// `job-agent scan` remembers in data/seen.json (gh:<board>:<id> there).
const PREFIX = { greenhouse: 'gh', lever: 'lv', ashby: 'ab', smartrecruiters: 'sr', workable: 'wk', recruitee: 'rc' };
export function postingKey(p) {
  if (!p?.ats || !p.id) return '';
  return `${PREFIX[p.ats]}:${String(p.ats === 'recruitee' ? `${p.board}/${p.id}` : p.id).toLowerCase()}`;
}

function seenKey(id) {
  const m = /^(gh|lv|ab|sr|wk|rc):([^:]*):(.+)$/.exec(String(id));
  return m ? `${m[1]}:${(m[1] === 'rc' ? `${m[2]}/${m[3]}` : m[3]).toLowerCase()}` : '';
}

// Systems whose links carry the posting's id among parts that change (a language, a title, the
// page it was clicked on). `check` can't ask them, but the id still says which posting it is.
const NAMED = [
  [/(?:^|\.)linkedin\.com$/, (u) => u.searchParams.get('currentJobId') ?? /^\/jobs\/view\/(?:.*-)?(\d+)\/?$/.exec(u.pathname)?.[1]],
  [/(?:^|\.)indeed\.[a-z.]+$/, (u) => u.searchParams.get('jk') ?? u.searchParams.get('vjk')],
  // "External_Career_Site" is the board's own name, not a posting's.
  [/\.myworkday(?:jobs|site)\.com$/, (u) => /\/(?:job|details)\/.*_((?=[A-Za-z-]*\d)[A-Za-z0-9-]+)(?:\/apply(?:\/.*)?)?\/?$/.exec(u.pathname)?.[1]],
  [/\.icims\.com$/, (u) => /^\/jobs\/(\d+)\//.exec(u.pathname)?.[1]],
  [/\.jobs\.personio\.com$/, (u) => /^\/job\/(\d+)/.exec(u.pathname)?.[1]],
  [/\.bamboohr\.com$/, (u) => /^\/(?:careers|jobs|hiring\/jobs)\/(\d+)/.exec(u.pathname)?.[1]],
  [/^jobs\.jobvite\.com$/, (u) => /\/job\/([A-Za-z0-9]+)/.exec(u.pathname)?.[1]],
];
// The last word of a page that lists openings, and the job systems whose pages do when they name no posting.
const LISTS = /^(?:[a-z]{2}(?:[-_][a-z]{2})?|(?:[a-z]+-)?(?:careers?|jobs?|openings?|positions?|vacanc(?:y|ies)|roles?|opportunities|listings?)|(?:join|work)(?:-.*)?|(?:job)?search|about(?:-us)?|company|teams?|hiring|karriere|stellen(?:angebote)?|emplois?|carrieres?|recrutement|empleos?|vagas|vacatures)?(?:\.\w{2,5})?$/i;
const ATS_HOST = /(?:^|\.)(?:greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|recruitee\.com|myworkday(?:jobs|site)\.com)$/;
// A parameter that names the posting, one that names the employer on a host many share, and those
// that only say how someone got there or how to show the page.
const ID_PARAM = /^(?:job|jobid|job_id|jid|pid|id|req|reqid|req_id|jobreqid|career_job_req_id|requisition|requisitionid|vacancy|vacancyid|position|positionid|posting|postingid|opening|openingid|opportunityid|gh_jid|ashby_jid)$/i;
const OWNER_PARAM = /^(?:company|cid|ccid|client|clientid|clientkey|tenant|org|portal)$/i;
const NOISE_PARAM = /^(?:utm_.*|gh_src|[gmtd]clid|gbraid|wbraid|fbclid|msclkid|igshid|mc_[ce]id|_hs(?:enc|mi)|hs.*tracking|trk.*|tracking.*|ref(?:id|errer|erral)?|rltr|source|src|sourceid|lever-(?:source|origin).*|ashby_(?!jid$).*|jobsite|campaign.*|sid|session.*|lang|language|locale|hl|in_iframe|embed|mode|mobile)$/i;
const LANGUAGE_PARAM = /^(?:lang|language|locale|hl)$/i;
// Beside an id, how a list was searched or shown, and what an ad network counts.
const VIEW_PARAM = /^(?:page.*|pg|start|offset|limit|size|rows|sort.*|q|query|keywords?|search.*|loc|location.*|radius|distance|zip.*|lat.*|lng|lon.*|ts|timestamp|t|v|ver|version|cb|step|_.*|rx_.*|jr_id|bid)$/i;
// "/jobs/4123", "/job/R0012345", a UUID; not a year.
const PATH_ID = /(?:^|[/_-])(?:(?!(?:19|20)\d\d(?!\d))\d{3,}|(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]{8,})(?=$|[/_.-])/i;

// What a link says: `key`, its identity, and `id`, whether that names one posting. The key is the
// posting's on an ATS link, else the id its site puts in the link, else host, path and whatever
// parameters could name the posting. One posting shared from two places is one posting; two
// postings on one page (`?job=1`, `?job=2`) are two.
function readLink(url) {
  const key = postingKey(detectPosting(url));
  if (key) return { key, id: true, sure: true, path: '' };
  const u = toUrl(url);
  if (!u) return { key: String(url ?? '').trim(), id: false, path: '' };
  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/(?<=\.jobs\.personio)\.de$/, '.com'); // one board, two addresses
  for (const [site, idOf] of NAMED) {
    const id = site.test(host) && idOf(u);
    if (id) return { key: `${host.replace(/^[a-z]{2}\.(?=linkedin|indeed)/, '')}:${id.toLowerCase()}`, id: true, sure: true, path: '' };
  }
  const path = u.pathname.replace(/\/(?:apply|application)?\/*$/, '').replace(/\/+$/, '');
  const all = [...u.searchParams].filter(([, v]) => v !== '');
  const ids = all.filter(([k]) => ID_PARAM.test(k));
  // "?ref=8841" on a page whose path names no posting is the posting's own number.
  const bare = !ids.length && !/\d/.test(path);
  const isRef = ([k, v]) => bare && /^ref$/i.test(k) && /\d/.test(v);
  const kept = all.filter(([k, v]) => (ids.length
    ? ID_PARAM.test(k) || OWNER_PARAM.test(k) || (/\d/.test(v) && !NOISE_PARAM.test(k) && !VIEW_PARAM.test(k))
    : !NOISE_PARAM.test(k) || isRef([k, v])));
  const query = kept.map(([k, v]) => `${k.toLowerCase()}=${v}`).sort().join('&');
  // A page that keeps its address after the #: the language it is shown in is no part of the posting there either.
  const [at, asked = ''] = /^#!?\//.test(u.hash) ? u.hash.split(/\?(.*)/s) : [''];
  const said = asked.split('&').filter((p) => p && !LANGUAGE_PARAM.test(p.split('=')[0])).join('&');
  const route = at + (said ? `?${said}` : '');
  return {
    key: host + path + (query ? `?${query}` : '') + route,
    id: ids.length > 0 || kept.some(isRef) || PATH_ID.test(path + route.slice(1)),
    sure: ids.some(([k, v]) => !/^p?id$/i.test(k) && /\d/.test(v)), // "?id=" may name the page
    path: path + route,
  };
}
export const linkKey = (url) => readLink(url).key;

/** What a link leads to: `posting`, one opening for certain; `list`, a page of them; '' when it could be either. */
export function whatLink(url) {
  const { sure, id, path } = readLink(url);
  if (sure) return 'posting';
  return !id && (ATS_HOST.test(toUrl(url)?.hostname.toLowerCase() ?? '') || LISTS.test(path.split('/').at(-1))) ? 'list' : '';
}

/**
 * Does the link name one posting, or a page that may hold many, like "acme.com/careers"? An id in it
 * says so, and so does an address made of the words of every title given.
 */
export function namesPosting(url, ...titles) {
  const { id, path } = readLink(url);
  if (id) return true;
  const slug = new Set(titleKey(path).split(' '));
  return titles.length > 0 && titles.every((title) => {
    const words = titleKey(title).split(' ');
    const shared = words.filter((w) => slug.has(w)).length;
    return shared >= 2 || shared === words.length;
  });
}

// The site a link belongs to: a repost is the same site listing the role again under a new
// link, while the same role found on two sites is one listing seen twice.
const sourceOf = (url) => detectPosting(url)?.ats ?? toUrl(url)?.hostname.toLowerCase().replace(/^www\./, '') ?? '';

// --- asking the vendor -------------------------------------------------------------------

async function call(url, { timeoutMs = TIMEOUT_MS, redirect = 'error' } = {}) {
  try {
    const res = await globalThis.fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, redirect, signal: AbortSignal.timeout(timeoutMs) });
    return { res };
  } catch (e) {
    return { error: failure(e, timeoutMs) };
  }
}
async function readJson(res) {
  try { return await res.json(); } catch { return undefined; }
}
const redirectTarget = (res, base) => {
  if (!REDIRECTS.has(res.status)) return null;
  try { return new URL(res.headers.get('location') ?? '', base); } catch { return null; }
};

// Text from a vendor, safe to print: no control characters (a terminal escape included).
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
const webUrl = (v) => (typeof v === 'string' && /^https?:\/\/\S+$/.test(v) ? clean(v) : '');
const day = (v) => {
  if (v == null || v === '') return '';
  const d = new Date(typeof v === 'number' ? v : String(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};
function workModel(value, remote) {
  const s = String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (s === 'remote' || remote === true) return 'Remote';
  if (s === 'hybrid') return 'Hybrid';
  if (s === 'onsite' || s === 'inoffice') return 'On-site';
  return '';
}
function place(where, model) {
  const w = clean(where);
  if (!model || w.toLowerCase().includes(model.toLowerCase())) return w;
  return w ? `${w} · ${model}` : model;
}

const unknown = (reason, extra = {}) => ({ status: 'unknown', reason, ...extra });
const NEXT = {
  page: 'Open the posting page and read it: a full description and an Apply button mean open, a notice that the job was not found or takes no more applications means closed, and a page that does not load proves nothing.',
  moved: 'The company may have moved to another job system: find its current board (job-agent discover "<Company>") and look for the role there.',
  employer: 'Find the role on the employer\'s own careers page or job board (job-agent discover "<Company>" finds the board), then check that link.',
  retry: 'Try again later.',
};

// Greenhouse: a per-posting endpoint; a 404 is double-checked against the board's full list.
const ghJob = (board, id) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`;
const ghFacts = (j) => ({
  title: clean(j?.title), company: clean(j?.company_name), location: clean(j?.location?.name),
  posted: day(j?.first_published), updated: day(j?.updated_at), canonical_url: webUrl(j?.absolute_url),
});

async function greenhouse(p, ctx) {
  let board = p.board;
  if (!board) {
    const found = await ghFindBoard(p, ctx);
    if (found.status) return found;
    board = found.board;
  }
  const r = await call(ghJob(board, p.id), ctx.opts);
  if (r.error) return unknown(`Greenhouse didn't answer: ${r.error}`, { board, next: NEXT.retry });
  if (r.res.status === 200) {
    const j = await readJson(r.res);
    if (String(j?.id ?? '') !== p.id) return unknown('Greenhouse answered with something that is not this posting', { board });
    return { status: 'open', reason: 'Greenhouse lists the posting', board, ...ghFacts(j) };
  }
  if (r.res.status !== 404 && r.res.status !== 410) return unknown(`Greenhouse answered HTTP ${r.res.status}`, { board, next: NEXT.retry });
  const code = r.res.status;
  const list = await call(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs`, ctx.opts);
  if (!list.error && (list.res.status === 404 || list.res.status === 410)) {
    return unknown(`the whole "${board}" board is gone from Greenhouse, not just this posting`, { board, next: NEXT.moved });
  }
  if (!list.error && list.res.status === 200) {
    const j = await readJson(list.res);
    if (Array.isArray(j?.jobs)) {
      return j.jobs.some((x) => String(x?.id) === p.id)
        ? unknown(`Greenhouse answers ${code} for the posting but still lists it on the board`, { board, next: NEXT.page })
        : { status: 'closed', reason: `Greenhouse answers ${code} for the posting, and the board's full list no longer has it`, board };
    }
  }
  return { status: 'closed', reason: `Greenhouse answers ${code} for the posting (its board list couldn't be read to double-check)`, board };
}

// A posting embedded in a company's own site names no board: Greenhouse's embed link
// redirects to one. Failing that, try the likely boards, where only a 200 means anything.
async function ghFindBoard(p, ctx) {
  const r = await call(`https://boards.greenhouse.io/embed/job_app?token=${p.id}`, { ...ctx.opts, redirect: 'manual' });
  const t = r.error ? null : redirectTarget(r.res, 'https://boards.greenhouse.io');
  const board = t && t.protocol === 'https:' && /(^|\.)greenhouse\.io$/.test(t.hostname) && t.searchParams.get('token') === p.id ? t.searchParams.get('for') : null;
  if (safe(board)) return { board };
  for (const guess of boardGuesses('greenhouse', p.host, ctx.portals)) {
    const g = await call(ghJob(guess, p.id), ctx.opts);
    if (g.error || g.res.status !== 200) continue;
    const j = await readJson(g.res);
    if (String(j?.id ?? '') === p.id) return { status: 'open', reason: 'Greenhouse lists the posting', board: guess, ...ghFacts(j) };
  }
  return unknown("Greenhouse didn't say which board this posting is on", { next: NEXT.page });
}

function boardGuesses(ats, host, portals) {
  if (!host || GH_HOSTS.has(host)) return [];
  const labels = host.split('.');
  labels.pop();
  if (labels.length > 1 && /^(co|com)$/.test(labels.at(-1))) labels.pop();
  const label = (labels.at(-1) ?? '').toLowerCase();
  const fromPortals = (portals?.companies ?? [])
    .filter((c) => c?.ats === ats && (String(c.board ?? '').toLowerCase() === label || companyKey(c.name).replace(/ /g, '') === label))
    .map((c) => String(c.board));
  return [...new Set([...fromPortals, label])].filter(safe).slice(0, 3);
}

const listed = (values) => values.filter((v) => typeof v === 'string' && v).join(' • ');

// Lever: a per-posting endpoint. Its public API also leaves out confidential postings that
// are still open, so a 404 there is not proof.
async function lever(p, ctx) {
  const r = await call(`https://${p.apiHost}/v0/postings/${p.board}/${p.id}`, ctx.opts);
  if (r.error) return unknown(`Lever didn't answer: ${r.error}`, { next: NEXT.retry });
  if (r.res.status === 404) return unknown("Lever's public API answers 404, which it also does for confidential postings that are still open, so that isn't proof it closed", { next: NEXT.page });
  if (r.res.status !== 200) return unknown(`Lever answered HTTP ${r.res.status}`, { next: NEXT.retry });
  const j = await readJson(r.res);
  if (String(j?.id ?? '').toLowerCase() !== p.id.toLowerCase()) return unknown('Lever answered with something that is not this posting');
  const where = listed([j?.categories?.allLocations].flat()) || j?.categories?.location;
  return {
    status: 'open', reason: 'Lever lists the posting',
    title: clean(j?.text), location: place(where, workModel(j?.workplaceType)), posted: day(j?.createdAt), canonical_url: webUrl(j?.hostedUrl),
  };
}

// Ashby: the API is the public board. A posting set to unlisted isn't on it, though whoever has its
// link can still apply, so a posting the board doesn't list is not proven closed.
async function ashby(p, ctx) {
  if (!p.board) { // embedded in the company's own site: the likely boards, where only a posting they list means anything
    for (const board of boardGuesses('ashby', p.host, ctx.portals)) {
      const found = await ashby({ ...p, board }, ctx);
      if (found.status === 'open') return { ...found, board };
    }
    return unknown("The link doesn't say which board on Ashby this posting is on", { next: NEXT.page });
  }
  const r = await call(`https://api.ashbyhq.com/posting-api/job-board/${p.board}`, { ...ctx.opts, timeoutMs: ctx.opts.timeoutMs ?? SLOW_TIMEOUT_MS });
  if (r.error) return unknown(`Ashby didn't answer: ${r.error}`, { next: NEXT.retry });
  if (r.res.status === 404) return unknown(`Ashby has no public board named "${p.board}": the board is turned off or the company moved`, { next: NEXT.moved });
  if (r.res.status !== 200) return unknown(`Ashby answered HTTP ${r.res.status}`, { next: NEXT.retry });
  const j = await readJson(r.res);
  if (!Array.isArray(j?.jobs)) return unknown('Ashby answered with something that is not a job board');
  const job = j.jobs.find((x) => typeof x?.id === 'string' && x.id.toLowerCase() === p.id.toLowerCase());
  if (!job) return unknown("Ashby's public board for this company doesn't list the posting: it closed, or it is unlisted and open only to people with its link", { next: NEXT.page });
  const where = listed([job.location, ...[job.secondaryLocations].flat().map((s) => s?.location)]);
  return {
    status: 'open', reason: 'Ashby lists the posting',
    title: clean(job.title), location: place(where, workModel(job.workplaceType, job.isRemote)), posted: day(job.publishedAt), canonical_url: webUrl(job.jobUrl),
    notes: job.isListed === false ? ["unlisted: not shown on the company's board, reachable by direct link only"] : [],
  };
}

// SmartRecruiters: a per-posting endpoint that says whether the posting is active. It
// answers 400 or 404 for links it doesn't recognise, so those prove nothing.
async function smartrecruiters(p, ctx) {
  const r = await call(`https://api.smartrecruiters.com/v1/companies/${p.board}/postings/${p.id}`, ctx.opts);
  if (r.error) return unknown(`SmartRecruiters didn't answer: ${r.error}`, { next: NEXT.retry });
  if ([400, 404, 410].includes(r.res.status)) return unknown(`SmartRecruiters answers ${r.res.status}, which it also gives for links it doesn't recognise, so that isn't proof it closed`, { next: NEXT.page });
  if (r.res.status !== 200) return unknown(`SmartRecruiters answered HTTP ${r.res.status}`, { next: NEXT.retry });
  const j = await readJson(r.res);
  const same = [j?.id, j?.uuid].some((v) => v != null && String(v).toLowerCase() === p.id.toLowerCase());
  if (!same || typeof j?.active !== 'boolean') return unknown("SmartRecruiters answered without saying whether the posting is active", { next: NEXT.page });
  const l = j.location ?? {};
  const facts = {
    title: clean(j.name), company: clean(j.company?.name), location: place([l.city, l.region, l.country].filter(Boolean).join(', '), workModel('', l.remote)),
    posted: day(j.releasedDate), canonical_url: webUrl(j.postingUrl) || `https://jobs.smartrecruiters.com/${p.board}/${p.id}`,
  };
  return j.active
    ? { status: 'open', reason: 'SmartRecruiters marks the posting active', ...facts }
    : { status: 'closed', reason: 'SmartRecruiters marks the posting inactive', ...facts };
}

// Workable: a per-posting endpoint; "published" is open and 404 ("job not found") is gone.
// A share link (/j/<code>) names no company: its own redirect does.
async function workable(p, ctx) {
  let account = p.board;
  if (!account) {
    const r = await call(`https://apply.workable.com/j/${p.id}`, { ...ctx.opts, redirect: 'manual' });
    const t = r.error ? null : redirectTarget(r.res, 'https://apply.workable.com');
    const m = t && t.protocol === 'https:' && t.hostname === 'apply.workable.com' ? /^\/([^/]+)\/j\/([A-Za-z0-9_-]+)\/?$/.exec(t.pathname) : null;
    if (!m || m[2] !== p.id || !safe(m[1])) return unknown("Workable didn't say which company this share link belongs to", { next: NEXT.page });
    account = m[1];
  }
  const r = await call(`https://apply.workable.com/api/v2/accounts/${account}/jobs/${p.id}`, ctx.opts);
  if (r.error) return unknown(`Workable didn't answer: ${r.error}`, { board: account, next: NEXT.retry });
  if (r.res.status === 404) return { status: 'closed', reason: 'Workable answers 404 ("job not found") for the posting', board: account };
  if (r.res.status !== 200) return unknown(`Workable answered HTTP ${r.res.status}`, { board: account, next: NEXT.retry });
  const j = await readJson(r.res);
  if (!j || typeof j !== 'object') return unknown('Workable answered with something that is not a posting', { board: account });
  const loc = j.location;
  const where = typeof loc === 'string' ? loc : [loc?.city, loc?.region, loc?.country].filter(Boolean).join(', ');
  const facts = {
    board: account, title: clean(j.title), location: place(where, workModel(j.workplace, j.remote)),
    posted: day(j.published), canonical_url: `https://apply.workable.com/${account}/j/${p.id}/`,
  };
  return j.state === 'published'
    ? { status: 'open', reason: 'Workable reports the posting published', ...facts }
    : unknown(`Workable reports the posting as "${clean(String(j.state ?? 'no state'))}", which is neither clearly open nor closed`, { ...facts, next: NEXT.page });
}

// Recruitee: the company's public offers. One it shares by link only isn't among them.
async function recruitee(p, ctx) {
  const r = await call(`https://${p.board}.recruitee.com/api/offers/`, ctx.opts);
  if (r.error) return unknown(`Recruitee didn't answer: ${r.error}`, { next: NEXT.retry });
  if (r.res.status === 404) return unknown(`Recruitee has no public offers list for "${p.board}"`, { next: NEXT.moved });
  if (r.res.status !== 200) return unknown(`Recruitee answered HTTP ${r.res.status}`, { next: NEXT.retry });
  const j = await readJson(r.res);
  if (!Array.isArray(j?.offers)) return unknown('Recruitee answered with something that is not a list of offers');
  const want = p.id.toLowerCase();
  const slugOf = (u) => /\/o\/([^/?#]+)/.exec(String(u ?? ''))?.[1]?.toLowerCase() ?? '';
  const o = j.offers.find((x) => String(x?.slug ?? '').toLowerCase() === want || String(x?.id ?? '') === p.id || slugOf(x?.careers_url) === want);
  if (!o) return unknown("the company's public offers on Recruitee don't include it: it closed, or it is shared by link only", { next: NEXT.page });
  const where = o.location || [o.city, o.country].filter(Boolean).join(', ');
  return {
    status: 'open', reason: 'Recruitee lists the offer',
    title: clean(o.title), company: clean(o.company_name), location: place(where, workModel('', o.remote)),
    posted: day(o.published_at), canonical_url: webUrl(o.careers_url),
  };
}

const CHECKS = { greenhouse, lever, ashby, smartrecruiters, workable, recruitee };

function portalsName(portals, ats, board) {
  const b = String(board ?? '').toLowerCase();
  const hit = (portals?.companies ?? []).find((c) => c?.ats === ats && String(c.board ?? '').toLowerCase() === b);
  return hit ? clean(String(hit.name ?? '')) : '';
}

export async function checkPosting(url, { portals = null, now = new Date(), timeoutMs } = {}) {
  const out = {
    url: clean(String(url ?? '')), status: 'unknown', reason: '', next: '', ats: null, board: '', key: '',
    canonical_url: '', title: '', company: '', location: '', posted: '', updated: '', age_days: null, age_from: '', notes: [],
  };
  const u = toUrl(out.url);
  if (!u || (u.protocol !== 'https:' && u.protocol !== 'http:')) return { ...out, reason: 'that is not a web address' };
  const agg = aggregatorOf(u);
  if (agg) return { ...out, reason: `${agg} is a job aggregator: its copy can stay up long after the employer closed the role, so it proves nothing either way`, next: NEXT.employer };
  const p = detectPosting(u);
  if (!p) return { ...out, reason: `not a link to one posting on ${SUPPORTED}, the systems with a public API to ask`, next: NEXT.page };

  const r = await CHECKS[p.ats](p, { portals, opts: timeoutMs ? { timeoutMs } : {} });
  Object.assign(out, { ats: p.ats, board: p.board ?? '' }, r, { notes: r.notes ?? [] });
  out.board ||= '';
  out.key = postingKey({ ats: p.ats, board: out.board, id: p.id });
  out.company ||= portalsName(portals, p.ats, out.board) || out.board;
  const since = out.posted || out.updated;
  if (since) {
    out.age_from = out.posted ? 'posted' : 'updated';
    out.age_days = Math.max(0, Math.floor((now - Date.parse(`${since}T00:00:00Z`)) / DAY));
  }
  return out;
}

// --- earlier sightings ---------------------------------------------------------------------

// The words of a title as a set, so two listings of one role match whatever their word
// order and punctuation, while a title with one more word (a city, a level, a team) is a
// different opening.
const GENDER = /\(\s*[mwfdhx](?:\s*[/|,]\s*(?:[mwfdhx]|div|divers|nb)){1,3}\s*\)|\((?:all genders?|alle geschlechter|gn)\)|(?:^|\s)[mwfdhx]\s*\/\s*[mwfdhx](?:\s*\/\s*(?:[mwfdhx]|div))?(?=\s|$)/giu;
const TITLE_SYNONYMS = { sr: 'senior', snr: 'senior', jr: 'junior', mgr: 'manager' };
const FILLER = new Set(['and', 'of', 'the', 'for', 'a', 'an']);
export function titleKey(title) {
  const raw = String(title ?? '').trim().toLowerCase();
  const words = raw.normalize('NFD').replace(/\p{Mn}/gu, '')
    .replace(GENDER, ' ')
    .replace(/([cf])\+\+/g, ' $1pp ').replace(/([cf])#/g, ' $1sharp ')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    .map((w) => TITLE_SYNONYMS[w] ?? w)
    .filter((w) => !FILLER.has(w));
  return [...new Set(words)].sort().join(' ') || raw;
}

function entry(company, title, url, date) {
  if (typeof url !== 'string' || !/^https?:\/\/[^\s\u0000-\u001f\u007f-\u009f]+$/.test(url)) return null;
  const p = detectPosting(url);
  return {
    company: clean(String(company ?? '')), title: clean(String(title ?? '')), url, date: /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : '',
    link: linkKey(url), source: sourceOf(url), board: p?.board ? `${p.ats}:${String(p.board).toLowerCase()}` : '',
  };
}

// What earlier scans saw: data/pipeline.md (company, title, link and the scan's date) and
// data/seen.json (each posting already shown, with its company, title, link and the day it
// was first shown; bare ids from older versions). null when neither file exists.
export function readHistory({ seen, pipeline } = {}) {
  let found = false;
  const keys = new Set();
  const entries = [];
  if (seen && existsSync(seen)) {
    found = true;
    let list;
    try { list = JSON.parse(readFileSync(seen, 'utf8')); } catch { list = []; }
    for (const item of Array.isArray(list) ? list : []) {
      if (typeof item === 'string') { const k = seenKey(item); if (k) keys.add(k); continue; }
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id === 'string' && seenKey(item.id)) keys.add(seenKey(item.id));
      const e = entry(item.company, item.title, item.url, String(item.date ?? item.first_seen ?? '').slice(0, 10));
      if (e) entries.push(e);
    }
  }
  if (pipeline && existsSync(pipeline)) {
    found = true;
    let date = '';
    for (const line of readFileSync(pipeline, 'utf8').split(/\r?\n/)) {
      const h = /^#{2,}\s.*?(\d{4}-\d{2}-\d{2})/.exec(line);
      if (h) { date = h[1]; continue; }
      const m = /^\s*[-*]\s*\[[ xX!]\]\s*\*\*(.+?)\*\*\s*[—–-]\s*\[(.+)\]\((\S+?)\)/.exec(line);
      const e = m && entry(m[1], m[2], m[3], date);
      if (e) entries.push(e);
    }
  }
  // A scan writes both files: one link on one day is one sighting.
  const sightings = new Map(entries.map((e) => [`${e.link} ${e.date}`, e]));
  return found ? { keys, entries: [...sightings.values()] } : null;
}

// How often this company and role were seen before, under which links, and whether that
// looks like a repost: the same site listing it again under a new link, first seen on a
// different day, within REPOST_WINDOW_DAYS. Links first seen the same day are concurrent
// openings (other places or teams), not a repost.
export function historyFor(result, history, now = new Date()) {
  if (!history) return null;
  const link = result.key || linkKey(result.url);
  const links = new Set([link, result.canonical_url && linkKey(result.canonical_url)].filter(Boolean));
  const own = history.entries.filter((e) => links.has(e.link));
  const out = {
    posting_seen: own.length > 0 || history.keys.has(result.key), first_seen_link: minDate(own),
    sightings: null, first_seen: '', other_links: [], other_link_count: 0, repost: false, concurrent: false,
  };
  const last = own.at(-1);
  if (last?.title) out.seen_as = { company: last.company, title: last.title };
  const title = result.title || last?.title || '';
  if (!title) return out;
  const tKey = titleKey(title);
  const cKey = companyKey((result.title ? result.company : last?.company) || result.company || '');
  const board = result.ats && result.board ? `${result.ats}:${String(result.board).toLowerCase()}` : '';
  const same = history.entries.filter((e) => titleKey(e.title) === tKey && ((cKey && companyKey(e.company) === cKey) || (board && e.board === board)));
  out.sightings = same.length;
  out.first_seen = minDate(same);
  const groups = new Map();
  for (const e of same) {
    if (links.has(e.link)) continue;
    const g = groups.get(e.link) ?? { url: e.url, source: e.source, dates: [] };
    if (e.date) g.dates.push(e.date);
    groups.set(e.link, g);
  }
  const others = [...groups.values()].map((g) => ({ url: g.url, source: g.source, first_seen: g.dates.sort()[0] ?? '' }))
    .sort((a, b) => b.first_seen.localeCompare(a.first_seen));
  out.other_links = others.slice(0, 5).map(({ url, first_seen }) => ({ url, first_seen }));
  out.other_link_count = others.length;
  const since = new Date(now - REPOST_WINDOW_DAYS * DAY).toISOString().slice(0, 10);
  const mine = { source: sourceOf(result.url), first_seen: out.first_seen_link || new Date(now).toISOString().slice(0, 10) };
  const recent = [mine, ...others].filter((g) => g.source === mine.source && g.first_seen && g.first_seen >= since);
  if (recent.length >= 2) {
    const days = new Set(recent.map((g) => g.first_seen));
    out.repost = days.size >= 2;
    out.concurrent = days.size === 1;
  }
  return out;
}

const minDate = (list) => list.map((e) => e.date).filter(Boolean).sort()[0] ?? '';

// The result with its history, plus the title and company an earlier scan saw when the
// vendor no longer gives them (a closed posting usually doesn't).
export function withHistory(result, history, now = new Date()) {
  const h = historyFor(result, history, now);
  const out = { ...result, notes: [...(result.notes ?? [])], history: h };
  if (!out.title && h?.seen_as) {
    out.title = h.seen_as.title;
    if (h.seen_as.company) out.company = h.seen_as.company;
    out.notes.push(`title and company from the scan of ${h.first_seen_link || 'an earlier day'}`);
  }
  return out;
}

// --- the report --------------------------------------------------------------------------

export function historyLine(h, status) {
  if (!h) return 'no history (no earlier scans in this workspace)';
  if (!h.sightings) {
    if (h.posting_seen) return `this link was in an earlier scan${h.first_seen_link ? ` (${h.first_seen_link})` : ''}`;
    return h.sightings === null ? 'no history' : 'no history (not in earlier scans)';
  }
  const n = h.other_link_count;
  let line = `this role at this company was seen ${h.sightings === 1 ? 'once' : `${h.sightings} times`} before, first on ${h.first_seen || 'an undated scan'}`;
  if (n) line += `, ${h.posting_seen ? 'also ' : ''}under ${n} other link${n === 1 ? '' : 's'}`;
  if (h.repost) line += '. Possible repost: the same site listed it again under a new link, on a different day';
  else if (h.concurrent) line += '. The other links were first seen the same day: likely other places or teams, not a repost';
  if (status === 'closed' && n) line += `. Another link for this role to check: ${h.other_links[0].url}`;
  return line;
}

export function formatCheck(r, { maxAgeDays = 0 } = {}) {
  const head = [r.status.toUpperCase(), r.title, r.company].filter(Boolean).join(' · ');
  const rows = [head, `  why:      ${r.reason}`];
  if (r.location) rows.push(`  where:    ${r.location}`);
  if (r.age_days !== null) {
    const date = r.age_from === 'posted' ? r.posted : r.updated;
    const old = maxAgeDays > 0 && r.age_days > maxAgeDays ? `, older than your scan's ${maxAgeDays}-day limit` : '';
    rows.push(`  ${r.age_from === 'posted' ? 'posted:  ' : 'updated: '} ${date} (${r.age_days} day${r.age_days === 1 ? '' : 's'} ago${old})`);
    if (r.age_from === 'posted' && r.updated && r.updated !== r.posted) rows.push(`  updated:  ${r.updated}`);
  }
  if (r.canonical_url) rows.push(`  link:     ${r.canonical_url}`);
  for (const n of r.notes ?? []) rows.push(`  note:     ${n}`);
  rows.push(`  history:  ${historyLine(r.history, r.status)}`);
  if (r.next) rows.push(`  next:     ${r.next}`);
  return rows.join('\n');
}
