// Which posting a link names, and which role a title names: what the scan, the check, the tracker and the
// to-apply list compare jobs by. All of it is read from the text itself; no site is asked.

export const toUrl = (input) => {
  try { return input instanceof URL ? input : new URL(String(input ?? '').trim()); } catch { return null; }
};

// One URL path segment that cannot change the path it is put into.
const SEGMENT = /^(?:[A-Za-z0-9._~-]|%20){1,200}$/;
export const safe = (v) => typeof v === 'string' && SEGMENT.test(v) && !v.includes('..');

export const GH_HOSTS = new Set(['boards.greenhouse.io', 'boards.eu.greenhouse.io', 'job-boards.greenhouse.io', 'job-boards.eu.greenhouse.io']);
const SR_PATH = /^\/([^/]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9]+)(?:-[^/]*)?\/?$/i;
const RECRUITEE_HOST = /^([a-z0-9][a-z0-9-]*)\.recruitee\.com$/;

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

export function seenKey(id) {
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
