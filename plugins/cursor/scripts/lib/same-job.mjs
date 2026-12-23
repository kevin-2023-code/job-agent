// Is this the same opening as one on file? The local list and tracker ask before they add a row, so a
// posting shared under another link isn't applied to twice, and a yes to one role is never taken for a
// yes to another.

import { companyKey, nameWords } from './discover.mjs';
import { linkKey, namesPosting, titleKey, whatLink } from './liveness.mjs';

const plain = (name) => String(name ?? '').trim().toLowerCase();
const legal = (name) => nameWords(name).join(' ') || plain(name); // "Stripe, Inc." is "Stripe"
const loose = (name) => companyKey(name) || plain(name); // "Palantir Technologies" is "Palantir", but "Mercury Systems" isn't "Mercury"

// "Backend Engineer, Payments" is one way to say "Backend Engineer"; "Office Manager" isn't.
function saysMore(a, b) {
  const [x, y] = [titleKey(a), titleKey(b)].map((t) => new Set(t.split(' '))).sort((p, q) => p.size - q.size);
  return [...x].every((w) => y.has(w));
}
export const sameLink = (a, b) => Boolean(a.url && b.url) && linkKey(a.url) === linkKey(b.url);

/**
 * How sure it is that two rows ({ company, role, url }) are one opening:
 *   same    they share a link that names one posting, and a title when the link could lead to more
 *   likely  one title at one company, and no link that says otherwise
 *   maybe   one title, under another link or at a company of nearly the same name; or one link and two
 *           titles, when the link could be one posting's: ask, or look
 *   ''      two openings, on one careers page or not
 */
export function likeness(a, b) {
  const title = titleKey(a.role) === titleKey(b.role);
  if (sameLink(a, b)) {
    const link = whatLink(a.url);
    if (link === 'posting') return 'same';
    if (namesPosting(a.url, a.role, b.role) && saysMore(a.role, b.role)) return 'same';
    return title ? 'likely' : link !== 'list' || saysMore(a.role, b.role) ? 'maybe' : '';
  }
  if (!title || loose(a.company) !== loose(b.company)) return '';
  return (a.url && b.url) || legal(a.company) !== legal(b.company) ? 'maybe' : 'likely';
}

/** The row that is the job by the first of these degrees that any row has. */
export function findJob(rows, job, ...degrees) {
  const of = rows.map((r) => likeness(r, job));
  return degrees.map((d) => rows[of.indexOf(d)]).find(Boolean);
}
