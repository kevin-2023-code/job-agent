// The filters in portals.yml: does the title hold this word, is the posting in one of these places,
// is it recent. A posting a filter drops is never seen again, while one let through costs a look,
// so a doubt here is settled in favour of keeping the posting.

import { openIn, readPlaces, within } from './places.mjs';
import { placeIsRemote } from './remote.mjs';
import { hasKeyword, hasWord } from './words.mjs';

// "remote" (in any wording) asks whether the posting is remote, "Remote, Germany" also whether it
// is open there.
function matchesPlace(job, wanted) {
  const fromHome = placeIsRemote(wanted);
  if (fromHome && !job.remote && !placeIsRemote(job.location)) return false;
  const asked = readPlaces(wanted);
  if (!asked.length) return fromHome || hasKeyword(job.location, wanted); // "hybrid"
  const named = readPlaces(job.location);
  // It names no place: a remote posting may be open there, and one that only says "Hybrid" may be there.
  if (!named.length) return fromHome || !job.remote;
  if (fromHome && named.every((at) => at.unknown)) return true; // "Remote - Zone A"
  const fits = fromHome ? openIn : within;
  return named.some((at) => asked.some((want) => fits(at, want)));
}

/** A filter as a list, also when it was written without the brackets or dashes of one: "locations: Germany". */
export const listOf = (value) => [value ?? []].flat().map((v) => String(v ?? '').trim()).filter(Boolean);

export function matchesFilters(job, filters = {}, now = new Date()) {
  const inc = listOf(filters.title_include);
  if (inc.length && !inc.some((k) => hasKeyword(job.title, k))) return false;
  if (listOf(filters.title_exclude).some((k) => hasWord(job.title, k))) return false;
  const locs = listOf(filters.locations);
  if (locs.length && !locs.some((k) => matchesPlace(job, k))) return false;

  const maxAge = Number(filters.max_age_days ?? 0);
  if (maxAge > 0 && job.posted) {
    const ageDays = (now - new Date(job.posted)) / 86_400_000;
    if (ageDays > maxAge) return false;
  }
  return true;
}

/** The places the filters ask for that this script doesn't know, unless one of these postings writes them: "Germny". */
export const strangePlaces = (jobs, wanted) => wanted.filter((l) => {
  const asked = readPlaces(l);
  return asked.length > 0 && asked.every((want) => want.unknown) && !jobs.some((job) => hasKeyword(job.location, l));
});

/**
 * The places of postings that match but for their place, when one of those is a town this script
 * doesn't know and the filters ask for a state, a country or a region it may lie in: [{ place, postings }].
 */
export function unknownPlaces(jobs, filters = {}, now = new Date()) {
  const { locations, ...others } = filters;
  const isWide = (l) => !placeIsRemote(l) && readPlaces(l).some((want) => !want.cities.size && !want.rest);
  if (!listOf(locations).some(isWide)) return [];
  const count = new Map();
  for (const job of jobs) {
    if (!readPlaces(job.location).some((at) => at.unknown)) continue;
    if (matchesFilters(job, filters, now) || !matchesFilters(job, others, now)) continue;
    count.set(job.location, (count.get(job.location) ?? 0) + 1);
  }
  return [...count].map(([place, postings]) => ({ place, postings })).sort((a, b) => b.postings - a.postings || a.place.localeCompare(b.place));
}
