// Is this the same opening as one on file? The local list and tracker ask before they add a row,
// so a posting shared under another link, or a company written another way, isn't applied to twice.

import { companyKey } from './discover.mjs';
import { linkKey, titleKey } from './liveness.mjs';

export const sameLink = (a, b) => Boolean(a && b) && linkKey(a) === linkKey(b);

// "Stripe, Inc." and "Stripe", "Sr. Backend Engineer" and "Senior Backend Engineer".
export function sameRole(a, b) {
  const company = companyKey(a.company);
  const same = company ? company === companyKey(b.company) : String(a.company).trim().toLowerCase() === String(b.company).trim().toLowerCase();
  return same && titleKey(a.role) === titleKey(b.role);
}

// With a link on both sides the link decides: one title can be two openings.
export const sameJob = (a, b) => (a.url && b.url ? sameLink(a.url, b.url) : sameRole(a, b));
