// Find a company's public job board: derive the board names its ATS probably uses, ask the
// same public board APIs `job-agent scan` reads (one request per name, a deadline on each),
// and add the best board to portals.yml without rewriting the rest of the file.

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { BOARDS } from './boards.mjs';
import { matchesFilters } from './match.mjs';
import { failure } from './net.mjs';
import { parseYaml } from './yaml-lite.mjs';

export const UA = 'job-agent';
export const MAX_PROBES = 18;
// A board this small may be another company's with the same name: say so.
export const SMALL_BOARD = 5;
const TIMEOUT_MS = 10_000;
const SLOW_TIMEOUT_MS = 20_000; // Ashby's board API is slow to answer
const CONCURRENCY = 4;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

// Legal forms dropped from the end of a name: "Acme Robotics, Inc." is "acme robotics".
const SUFFIXES = new Set([
  'inc', 'incorporated', 'llc', 'llp', 'lp', 'ltd', 'limited', 'corp', 'corporation', 'co', 'company',
  'plc', 'gmbh', 'mbh', 'ag', 'kg', 'ug', 'se', 'sa', 'sas', 'sarl', 'srl', 'spa', 'sl', 'bv', 'nv',
  'pty', 'pte', 'oy', 'oyj', 'ab', 'asa', 'aps', 'kk',
]);
// Words a brand drops on its board: "Palantir Technologies" is usually just "palantir".
const GENERIC = new Set(['technologies', 'technology', 'labs', 'software', 'systems', 'solutions', 'group', 'holdings', 'global', 'international', 'hq', 'com', 'io', 'app']);

// A name's words, accents folded and case kept; any script's letters count as letters.
function rawWords(name) {
  return String(name ?? '').normalize('NFKD').replace(/\p{Mn}/gu, '').replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function dropLegalForm(words, { keepThe = false } = {}) {
  const out = [...words];
  if (!keepThe && out.length > 1 && out[0].toLowerCase() === 'the') out.shift();
  while (out.length > 1 && SUFFIXES.has(out.at(-1).toLowerCase())) out.pop();
  return out;
}

export const nameWords = (name, opts) => dropLegalForm(rawWords(name), opts).map((w) => w.toLowerCase());

function coreWords(name) {
  const words = nameWords(name);
  while (words.length > 1 && GENERIC.has(words.at(-1))) words.pop();
  return words;
}

// One company, however it is written: "Stripe", "Stripe, Inc." and "STRIPE" share a key, and
// so do "Palantir Technologies" and "Palantir". "Scale" and "Scale AI" do not.
export const companyKey = (name) => coreWords(name).join(' ');
export function sameCompany(a, b) {
  const x = companyKey(a);
  return x !== '' && x === companyKey(b);
}

// Board names to try, most likely first, at most three: "The Trade Desk" → thetradedesk,
// tradedesk, trade-desk; "Palantir Technologies" → palantirtechnologies, palantir,
// palantir-technologies.
export function slugCandidates(name) {
  const words = nameWords(name);
  if (!words.length) return [];
  const out = [nameWords(name, { keepThe: true }).join(''), words.join(''), coreWords(name).join(''), words.join('-')];
  return [...new Set(out)].filter((s) => SLUG.test(s)).slice(0, 3);
}

// Ashby board names keep their case ("DeepL"): a name written in camel case is worth one
// more try on Ashby, written the same way.
function casedSlug(name) {
  const words = dropLegalForm(rawWords(name));
  if (!words.some((w) => /\p{Lu}/u.test(w.slice(1)))) return '';
  const s = words.join('');
  return SLUG.test(s) ? s : '';
}

export const isSlug = (s) => typeof s === 'string' && SLUG.test(s);

// Text from a board, safe to print: no control characters (a terminal escape included).
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim() : '');

// The boards worth trying first, first. boards.mjs says where each one is and how to read it.
export const ATS_ORDER = ['greenhouse', 'ashby', 'lever', 'workable', 'smartrecruiters', 'recruitee'];

// The probes for one company, in the order they are worth trying, capped at MAX_PROBES.
export function plannedProbes(name, slug) {
  const slugs = slug ? [slug] : slugCandidates(name);
  const fits = (ats, s) => !BOARDS[ats].ownHost || /^[A-Za-z0-9-]+$/.test(s); // a name in a web address
  const probes = slugs.flatMap((s) => ATS_ORDER.filter((ats) => fits(ats, s)).map((ats) => ({ ats, slug: s })));
  const cased = slug ? '' : casedSlug(name);
  if (cased && !slugs.includes(cased)) probes.splice(ATS_ORDER.length, 0, { ats: 'ashby', slug: cased }); // right after the likeliest name
  return { slugs, probes: probes.slice(0, MAX_PROBES) };
}

// One request to one board (its first page, which is enough to show it exists), and one more where the
// system keeps some boards on a second host. status: found (open roles), empty (the board exists, lists
// none), none (no such board), error (no usable answer).
export async function probeBoard(ats, slug, opts = {}) {
  const { url, elsewhere } = BOARDS[ats];
  const first = await probe(ats, slug, url(slug), opts);
  return first.status === 'none' && elsewhere ? probe(ats, slug, elsewhere(url(slug)), opts) : first;
}

async function probe(ats, slug, url, { timeoutMs, filters, now = new Date() }) {
  const spec = BOARDS[ats];
  const base = { ats, slug, url, count: 0, matching: null, titles: [] };
  const ms = timeoutMs ?? (spec.slow ? SLOW_TIMEOUT_MS : TIMEOUT_MS);
  let res;
  try {
    res = await globalThis.fetch(base.url, { headers: { 'user-agent': UA, accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(ms) });
  } catch (e) {
    if (spec.ownHost && e?.cause?.code === 'ENOTFOUND') return { ...base, status: 'none' };
    return { ...base, status: 'error', error: failure(e, ms) };
  }
  if (res.status === 404 || res.status === 410 || (spec.ownHost && res.status >= 300 && res.status < 400)) return { ...base, status: 'none' };
  if (res.status !== 200) return { ...base, status: 'error', error: res.status === 429 ? 'too many requests just now (HTTP 429)' : `HTTP ${res.status}` };
  let body;
  try { body = await res.json(); } catch { body = undefined; }
  const jobs = spec.read(body, slug);
  if (!jobs) return { ...base, status: 'error', error: 'an answer that is not a job board' };
  const count = spec.total?.(body) ?? jobs.length;
  if (!count) return { ...base, status: spec.emptyProvesNothing ? 'none' : 'empty' };
  const titles = [...new Set(jobs.map((j) => j.title).filter(Boolean))].slice(0, 3);
  const matching = filters ? jobs.filter((j) => matchesFilters(j, filters, now)).length : null;
  return { ...base, status: 'found', count, matching, titles };
}

// Probe the planned boards (a few at a time) and pick the best: the one with the most open
// roles, ties going to the ATS order above.
export async function discoverBoards(name, { slug, filters, timeoutMs, now } = {}) {
  const { slugs, probes } = plannedProbes(name, slug);
  const answers = new Map();
  const ask = async (p) => { answers.set(p, await probeBoard(p.ats, p.slug, { timeoutMs, filters, now })); return answers.get(p).status; };
  const waiting = probes.filter((p) => !BOARDS[p.ats].inTurn);
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (waiting.length) await ask(waiting.shift()); }));
  // After a few names it doesn't know, Workable answers nobody for some minutes, a scan of the
  // boards on file included: guesses go there last, one by one, and only while no board looks theirs.
  const theirs = () => [...answers.values()].some((r) => r.status === 'found' && r.count > SMALL_BOARD);
  for (const p of probes.filter((x) => BOARDS[x.ats].inTurn)) {
    if ((!slug && theirs()) || (await ask(p)) !== 'none') break;
  }
  const results = probes.map((p) => answers.get(p)).filter(Boolean);
  const boards = results.filter((r) => r.status === 'found')
    .sort((a, b) => b.count - a.count || ATS_ORDER.indexOf(a.ats) - ATS_ORDER.indexOf(b.ats));
  return {
    company: name,
    slugs,
    tried: results,
    boards,
    empty: results.filter((r) => r.status === 'empty'),
    errors: results.filter((r) => r.status === 'error'),
    best: boards[0] ?? null,
  };
}

// --- portals.yml -----------------------------------------------------------------------

export const portalsEntry = (name, board) => ({ name: clean(name), ats: board.ats, board: board.slug });

// A name any YAML reader (yaml-lite included) reads back as written. Double quotes and
// backslashes don't survive a flow map, so they are replaced or dropped.
function yamlName(name) {
  const v = clean(name).replace(/\\/g, '').replace(/"/g, "'");
  const plain = /^[A-Za-z0-9][A-Za-z0-9 .&()+/_-]*$/.test(v) && !/^(true|false|null|yes|no|on|off)$/i.test(v) && !/^-?\d+(\.\d+)?$/.test(v);
  return plain ? v : `"${v}"`;
}
// What a YAML reader gives back for that name.
const yamlNameValue = (name) => yamlName(name).replace(/^"(.*)"$/, '$1');

export function entryLine(entry, indent = 2, note = '') {
  const comment = note ? `  # ${clean(note).replace(/#/g, '')}` : '';
  return `${' '.repeat(indent)}- { name: ${yamlName(entry.name)}, ats: ${entry.ats}, board: ${entry.board} }${comment}`;
}

// The company in portals.yml that is this entry already: the same company, or the same board.
export function findInPortals(portals, entry) {
  for (const c of portals?.companies ?? []) {
    if (!c || typeof c !== 'object') continue;
    const sameBoard = c.ats === entry.ats && String(c.board ?? '').toLowerCase() === entry.board.toLowerCase();
    if (sameBoard || sameCompany(c.name, entry.name)) return c;
  }
  return null;
}

// portals.yml's text with the entry added as the last item of `companies:`. Every other byte
// stays as it was: comments, the filters, the order of the companies, the line endings.
export function addToPortalsText(text, entry, note = '') {
  const cr = text.includes('\r\n') ? '\r' : '';
  const lines = text.split('\n'); // a line keeps its \r, so joining with \n restores the file
  const head = lines.findIndex((l) => /^companies:/.test(l));
  if (head < 0) {
    const body = text === '' || text.endsWith('\n') ? text : `${text}${cr}\n`;
    return `${body}${body.trim() ? `${cr}\n` : ''}companies:${cr}\n${entryLine(entry, 2, note)}${cr}\n`;
  }
  const m = /^companies:[ \t]*(\[\s*\])?[ \t]*(#.*)?$/.exec(lines[head].replace(/\r$/, ''));
  if (!m) throw new Error('portals.yml lists its companies on one line; add the entry by hand');
  if (m[1]) lines[head] = `companies:${m[2] ? ` ${m[2]}` : ''}${lines[head].endsWith('\r') ? '\r' : ''}`;
  let last = head;
  let indent = null;
  for (let j = head + 1; j < lines.length; j++) {
    const t = lines[j].trim();
    if (!t || t.startsWith('#')) continue;
    const ind = lines[j].length - lines[j].trimStart().length;
    const item = t === '-' || t.startsWith('- ');
    if (ind === 0 && !item) break; // the next top-level key
    if (indent === null && item) indent = ind;
    last = j;
  }
  const line = entryLine(entry, indent ?? 2, note);
  if (last === lines.length - 1) {
    // The file ends on that line, with no newline: give it one, in the file's style.
    lines[last] += cr;
    lines.push(line);
  } else {
    lines.splice(last + 1, 0, line + cr);
  }
  return lines.join('\n');
}

// Add the entry to the portals.yml at `file` unless it is there already. The new text must
// parse to exactly the old file plus this one company, or nothing is written; the write is
// atomic (a temporary file, then a rename).
export function writeToPortals(file, entry, note = '') {
  const text = readFileSync(file, 'utf8');
  let before;
  try { before = parseYaml(text); } catch (e) { throw new Error(`portals.yml doesn't parse (${e.message}); fix it first`); }
  const already = findInPortals(before, entry);
  if (already) return { written: false, already };
  const next = addToPortalsText(text, entry, note);
  let after;
  try { after = parseYaml(next); } catch { after = null; }
  const expected = { ...before, companies: [...(before?.companies ?? []), { name: yamlNameValue(entry.name), ats: entry.ats, board: entry.board }] };
  if (JSON.stringify(after) !== JSON.stringify(expected)) {
    throw new Error('adding the entry would change portals.yml in an unexpected way; add it by hand');
  }
  const tmp = join(dirname(file), `.${basename(file)}.${process.pid}.tmp`);
  writeFileSync(tmp, next);
  renameSync(tmp, file);
  return { written: true, already: null };
}
