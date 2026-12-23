// Where a place is, for the filters in portals.yml. A filter names a country, a state or a city; a
// board writes a city alone ("San Francisco"), a code ("Austin, TX"), the local name ("München")
// or a whole region ("Remote - EMEA"). Compared as text, most of those would be dropped.

import * as names from './place-names.mjs';
import { withoutRemote } from './remote.mjs';
import { fold, hasKeyword } from './words.mjs';

const set = (text) => new Set(text.split(/\s+/));
const NO_COUNTRY = set(names.NO_COUNTRY);
const WORD_CODES = set(names.WORD_CODES);
const NO_PLACE = set(names.NO_PLACE);
const LONG_CODES = new Map(names.LONG_CODES.match(/\w+\s\w+/g).map((pair) => pair.split(/\s/)));

// --- the names, read once ----------------------------------------------------------------------

// "U.S." is "us". What sets a word apart is a comma of its own ("austin , tx , hybrid"), other
// punctuation a space.
const spacedOut = (s) => fold(s).replace(/(?<![a-z0-9])[a-z](?:\.[a-z])+(?![a-z0-9])\.?/g, (m) => m.replace(/\./g, '')).replace(/[,:()[\]{}+*]|\s[-–—]+|[-–—]+\s/g, ' , ')
  .replace(/[."“”–—_-]+/g, ' ').replace(/[市省区區]|全国|大陆/g, ' ').replace(/\s+/g, ' ').trim();

const NAMES = new Map(); // a name -> the cities it stands for and where they are, the places, the region
function named(name) {
  const key = spacedOut(name).replace(/ ,/g, '');
  if (!NAMES.has(key)) NAMES.set(key, { cities: new Set(), own: [], places: [], area: null, zone: false });
  return NAMES.get(key);
}
const add = (list, place) => { if (!list.some((p) => p.country === place.country && p.part === place.part)) list.push(place); };
const table = (text) => text.trim().split('\n').map((line) => {
  const [head, tail = ''] = line.split(':');
  return [head.trim(), tail.trim()];
});

const COUNTRIES = new Set();
const PARTS = new Set(); // "us-tx", "ca-on"
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const countryName = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
for (const code of LETTERS.flatMap((a) => LETTERS.map((b) => a + b))) {
  const name = NO_COUNTRY.has(code) ? '' : countryName.of(code.toUpperCase());
  if (!name) continue;
  COUNTRIES.add(code);
  add(named(name).places, { country: code });
}
for (const [head, cities] of table(names.PLACES)) {
  const [, code, called] = /^(\S+)\s*(.*)$/.exec(head);
  const place = { country: code.slice(0, 2), ...(code.length > 2 && { part: code }) };
  if (place.part) PARTS.add(code);
  for (const name of called.split('=').filter(Boolean)) add(named(name).places, place);
  for (const city of cities.split(', ').filter(Boolean)) {
    for (const name of city.split('=')) {
      named(name).cities.add(city.split('=')[0]);
      add(named(name).own, place);
    }
  }
}
for (const [head, cities] of table(names.METROS)) {
  const around = cities.split(', ');
  for (const name of head.split('=')) Object.assign(named(name), { cities: new Set([head.split('=')[0], ...around]), own: named(around[0]).own });
}
for (const [head, members] of table(names.REGIONS)) {
  const area = new Set(members.split(' ').flatMap((m) => [...(NAMES.get(m.replace('_', ' '))?.area ?? [m])]));
  for (const name of head.split('=')) Object.assign(named(name.replace('~', '')), { area, zone: name.startsWith('~') });
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LATIN = /^[\x20-\x7e]+$/;
const longestFirst = [...NAMES.keys()].sort((a, b) => b.length - a.length);
const NAMED = new RegExp( // "washington , dc" is "washington dc"
  `(?<![a-z0-9])(?:${longestFirst.filter((n) => LATIN.test(n)).map((n) => n.split(' ').map(escape).join('(?: ,)? ')).join('|')})(?![a-z0-9])`
  + `|${longestFirst.filter((n) => !LATIN.test(n)).map(escape).join('|')}`, 'g');

// --- reading a location ------------------------------------------------------------------------

// All a two-letter code can be: a country, a US state, a Canadian province.
const meanings = (code) => [
  ...(COUNTRIES.has(code) ? [{ country: code }] : []),
  ...['us', 'ca'].filter((c) => PARTS.has(`${c}-${code}`)).map((c) => ({ country: c, part: `${c}-${code}` })),
];

// The names, codes and unknown words of a text, in order. `capitals`: its words in capitals, or null
// when it has no small letters to tell them from.
function tokens(text, capitals) {
  const found = [];
  const masked = text.replace(NAMED, (m) => ` \u0001${found.push(NAMES.get(m.replace(/ ,/g, ''))) - 1} `);
  const isName = (w) => w[0] === '\u0001';
  const words = withoutRemote(masked).split(' ').filter((w) => w === ',' || isName(w) || (/^\p{L}[^\d]*$/u.test(w) && !/^[a-z]$/.test(w)));
  const ends = (w) => w === undefined || w === ',';
  // A code is set apart ("Austin, TX") or in capitals ("US-CA-Menlo Park", but not "Val-de-Marne"). In
  // a text all of one case it stands beside names only ("austin tx") or ends the text.
  const isCode = (w, i) => {
    const [before, after] = [words[i - 1], words[i + 1]];
    const apart = ends(before) && ends(after);
    if (WORD_CODES.has(w)) return apart && (capitals ? capitals.has(w) : before === ',' || words.length === 1);
    if (capitals) return apart || capitals.has(w);
    return after === undefined || ((ends(before) || isName(before)) && (after === ',' || isName(after)));
  };
  return words.flatMap((w, i) => {
    if (w === ',') return [];
    if (isName(w)) return [found[Number(w.slice(1))]];
    // Louisiana after a town, Los Angeles where a location starts with it.
    if (w === 'la' && words.slice(0, i).every((x) => x === ',') && (ends(words[i + 1]) || isName(words[i + 1]) || NO_PLACE.has(words[i + 1]))) return [NAMES.get('los angeles')];
    if (isCode(w, i)) {
      if (LONG_CODES.has(w)) return [{ places: [{ country: LONG_CODES.get(w) }] }];
      const places = /^[a-z]{2}$/.test(w) ? meanings(w) : [];
      if (places.length) return [{ places, code: w }];
    }
    return NO_PLACE.has(w) ? [] : [{ word: w }];
  });
}

const touches = (p, q) => p.country === q.country && (!p.part || !q.part || p.part === q.part);
const inside = (p, q) => p.country === q.country && (!q.part || p.part === q.part);
const any = (a, b, test) => a.some((p) => b.some((q) => test(p, q)));
// The countries every one of these can be in, and the places in them as exactly as they are given:
// "California, US" is California.
const shared = (lists) => [...new Set(lists[0].map((p) => p.country))].filter((c) => lists.every((l) => l.some((p) => p.country === c)));
const exact = (lists, countries) => countries.flatMap((c) => {
  const parts = lists.flat().filter((p) => p.country === c && p.part);
  return parts.length ? parts : [{ country: c }];
});
const agrees = (own, t) => t.places.some((p) => own.some((q) => p.country === q.country));

// Where a town is: `own` are the places it is known in, `said` the names and codes beside it.
function whereabouts({ own, said, town }) {
  if (!said.length) return own;
  const known = said.filter((t) => agrees(own, t)).map((t) => t.places);
  if (known.length) { // "Portland, OR"; in "Utrecht, UT, Netherlands" UT is no Utah
    const here = own.filter((p) => known.every((l) => any([p], l, touches)));
    return here.length ? here : exact(known, shared([own, ...known]));
  }
  const all = said.map((t) => t.places);
  const full = said.filter((t) => !t.code).map((t) => t.places);
  const common = shared(all);
  if (full.length) return common.length ? exact(all, common) : exact(full, shared(full)); // "Paris, Texas"
  if (!common.length) return [...own, ...all.flat()]; // "Hoover, AL - BM"
  // Only codes: a US state after a town, though DE and IN are Germany and India as often. A code
  // that doesn't fit the city may be a local one ("Milano, MI"), so the city counts too.
  const state = town && common.includes('us') && !said.some((t) => t.code === 'de' || t.code === 'in');
  return [...own, ...exact(all, state ? ['us'] : common)];
}

// Does this name or code say where the last place is, or start another?
function belongs(spot, t) {
  if (!spot.said.length) return true;
  if (spot.said.some((s) => agrees(spot.own, s))) return agrees(spot.own, t); // "Berlin, Germany, France"
  if (spot.town && spot.said.every((s) => s.code)) return true;               // "Zeist, UT, Netherlands"
  return shared([...spot.said, t].map((s) => s.places)).length > 0;            // "California, US", not "US, Canada"
}

function readPart(part) {
  const text = spacedOut(part);
  const capitals = /[a-z]/.test(part) ? new Set((part.match(/(?<![\p{L}\d])[A-Z]{2,3}(?![\p{L}\d])/gu) ?? []).map((w) => w.toLowerCase())) : null;
  const spots = [];
  let spot = null;
  const start = (s = {}) => { spot = { cities: new Set(), own: [], also: [], said: [], rest: [], town: false, area: null, zone: false, ...s }; spots.push(spot); };
  for (const t of tokens(text, capitals)) {
    if (t.word) {
      if (!spot || (spot.town && spot.said.length)) start();
      spot.rest.push(t.word);
      spot.town = true;
    } else if (t.area) {
      start({ area: t.area, zone: t.zone });
      spot = null;
    } else if (t.cities?.size) {
      const city = { cities: t.cities, own: t.own, town: true };
      const led = spot && !spot.town && spot.said.every((s) => any(s.places, t.own, touches)); // "US-CA-San Francisco"
      if (led) Object.assign(spot, city);
      else start({ ...city, also: t.places }); // "New York" is a state as well
    } else {
      if (!spot || !belongs(spot, t)) start();
      spot.said.push(t);
    }
  }
  const words = withoutRemote(text).replace(/[ ,]+/g, ' ').trim();
  if (!spots.length && words && !/\p{L}/u.test(words)) start(); // coordinates, a postcode
  const read = spots.map((s) => {
    const places = whereabouts(s);
    return {
      cities: s.cities, places, said: s.said.length > 0, also: s.said.length ? [] : s.also, area: s.area, zone: s.zone,
      rest: s.rest.join(' '), text: words, unknown: !places.length && !s.area,
    };
  });
  // "EMEA - Germany" is Germany, "Europe, Serbia, Poland" a list; a time zone counts when it is all there is.
  return read.filter((s) => {
    if (!s.area) return true;
    const others = read.filter((o) => o !== s && !o.unknown && !o.zone);
    return s.zone ? !others.length : new Set(others.flatMap((o) => o.places.map((p) => p.country)).filter((c) => s.area.has(c))).size !== 1;
  });
}

const cache = new Map();
/**
 * The places a location names: "London / Berlin; Remote - US" is three, "Hybrid" none. Each has its
 * `cities`, the `places` (country, and state) they may lie in and whether the text `said` so, a
 * region's countries (`area`), and the words that are none of these (`rest`). `unknown`: a town that
 * could be anywhere.
 */
export function readPlaces(location) {
  const key = String(location ?? '');
  if (!cache.has(key)) {
    if (cache.size > 5000) cache.clear();
    cache.set(key, key.normalize('NFKC').split(/[;|/•·・、\n]|(?<!,)\s(?:or|and|oder|und|&)\s/i).flatMap(readPart));
  }
  return cache.get(key);
}

// --- comparing ---------------------------------------------------------------------------------

const meets = (a, b) => [...a].some((x) => b.has(x));
// EMEA and Europe stand for each other; North and Latin America share Mexico and don't.
const overlap = (a, b) => [...a].filter((x) => b.has(x)).length * 2 >= Math.min(a.size, b.size);

/** Is this place the one asked for, or in it? */
export function within(at, want) {
  if (want.cities.size || want.rest) {
    if (at.said && want.said && !any(at.places, want.places, touches)) return false; // London, Ontario and London, UK
    if (!want.cities.size) return hasKeyword(at.text, want.rest);
    return meets(at.cities, want.cities) || any(at.places, want.also, inside);
  }
  if (want.area) return at.places.some((p) => want.area.has(p.country)) || Boolean(at.area && overlap(at.area, want.area));
  return any(at.places, want.places, inside) || Boolean(at.area && want.places.some((q) => !q.part && at.area.has(q.country)));
}

/** May a remote posting that names this place be open to someone in the one asked for? */
export function openIn(at, want) {
  if (within(at, want)) return true;
  if (at.area) return want.places.some((q) => at.area.has(q.country));
  // "Remote - California" means California; a remote job listed under a city is open to its country.
  const town = at.cities.size > 0 || at.rest !== '';
  return any(at.places, want.places, (p, q) => (town ? p.country === q.country : touches(p, q)));
}

/** Does this location name the place the filter asks for, under any of its names? */
export const inPlace = (location, wanted) => readPlaces(location).some((at) => readPlaces(wanted).some((want) => within(at, want)));
