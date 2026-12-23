// Is this the same opening as one on file? The local list and tracker ask before they add a row, so a
// posting shared under another link isn't applied to twice, and a yes to one role is never taken for a
// yes to another.

import { companyKey, nameWords } from './discover.mjs';
import { linkKey, namesPosting, titleKey } from './liveness.mjs';

const plain = (name) => String(name ?? '').trim().toLowerCase();
const legal = (name) => nameWords(name).join(' ') || plain(name); // "Stripe, Inc." is "Stripe"
const loose = (name) => companyKey(name) || plain(name); // "Palantir Technologies" is "Palantir", but "Mercury Systems" isn't "Mercury"

/**
 * How sure it is that two rows ({ company, role, url }) are one opening:
 *   same    they share a link that names one posting
 *   likely  one title at one company, and no link that says otherwise
 *   maybe   one title, under another link or at a company of nearly the same name: ask, or look
 *   ''      two openings, on one careers page or not
 */
export function likeness(a, b) {
  const title = titleKey(a.role) === titleKey(b.role);
  if (a.url && b.url && linkKey(a.url) === linkKey(b.url)) return namesPosting(a.url, a.role, b.role) ? 'same' : title ? 'likely' : '';
  if (!title || loose(a.company) !== loose(b.company)) return '';
  return (a.url && b.url) || legal(a.company) !== legal(b.company) ? 'maybe' : 'likely';
}

/** The first of these rows that is the job, by one of these degrees. */
export const findJob = (rows, job, ...degrees) => rows.find((r) => degrees.includes(likeness(r, job)));
