import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasKeyword, inPlace, isRemote, matchesFilters, placeIsRemote, titleIsRemote } from '../scripts/lib/match.mjs';

const all = (fn, cases) => { for (const [text, want] of cases) assert.equal(fn(text), want, `"${text}" should be ${want}`); };

test('a short word is a word of its own, a long one may sit anywhere', () => {
  all((t) => hasKeyword(t, 'AI'), [
    ['AI Engineer', true], ['Applied AI/ML Engineer', true], ['GenAI Engineer', true], ['AIOps Lead', true], ['AI工程师', true],
    ['Retail Manager', false], ['RETAIL LEAD', false], ['Maintainer', false],
  ]);
  all((t) => hasKeyword(t, 'ML'), [['MLOps Engineer', true], ['HTML Developer', false]]);
  assert.equal(hasKeyword('HTML Engineer', 'ML engineer'), false, 'nor at the start of a phrase');
  all((t) => hasKeyword(t, 'eng'), [['Senior Engineer', true], ['Challenge Lead', false]]);
  assert.equal(hasKeyword('Studios Coordinator', 'iOS'), false);
  assert.equal(hasKeyword('高级算法工程师', '工程师'), true);
  for (const k of ['C++', 'C#', '.NET']) assert.equal(hasKeyword(`Senior ${k} Developer`, k), true, k);
});

test('one word, however it is spaced', () => {
  all((t) => hasKeyword(t, 'backend'), [['Back-End Engineer', true], ['Back End Engineer', true], ['Backend Engineer', true], ['Frontend Engineer', false]]);
  all((t) => hasKeyword(t, 'full stack'), [['Fullstack Engineer', true], ['Full-Stack Developer', true]]);
});

test('a place answers to its other names', () => {
  const cases = {
    US: [['Austin, TX', true], ['Seattle, Washington', true], ['Remote, U.S.', true], ['Remote - USA', true], ['Sydney, Australia', false], ['Berlin, DE', false], ['Tbilisi, Georgia', false]],
    'United States': [['Boston, MA', true], ['Toronto, Canada', false]],
    California: [['San Diego, CA', true], ['Vancouver, Canada', false]],
    CA: [['San Diego, California', true], ['Chicago, IL', false]],
    NY: [['New York City', true], ['Sunnyvale, CA', false]],
    'New York': [['NYC', true]],
    UK: [['London, England', true], ['London, gb', true], ['Kyiv, Ukraine', false]],
    Munich: [['München', true]],
    Germany: [['Berlin, Deutschland', true]],
    Zurich: [['Zürich', true]],
    Shanghai: [['上海市', true]],
    'Austin, TX': [['Austin', true], ['Austin, Texas', true], ['Dallas, TX', false]],
    'Los Angeles': [['New Orleans, LA', false]],
  };
  for (const [want, list] of Object.entries(cases)) all((t) => inPlace(t, want), list);
});

test('remote in the words boards use, and not when they deny it', () => {
  all(placeIsRemote, [
    ['Remote', true], ['US-Remote', true], ['Work from Home', true], ['WFH', true], ['Telecommute', true], ['Homeoffice möglich', true], ['Télétravail', true],
    ['Teletrabajo', true], ['Praca zdalna', true], ['远程', true], ['フルリモート', true], ['Virtual Location - CA', true], ['Remote, no travel', true],
    ['Homeoffice - ohne Vorkenntnisse', true],
    ['No remote', false], ['Non-remote', false], ['Remote: No', false], ['New York (no remote)', false], ['Homeoffice: nicht möglich', false],
    ['kein Homeoffice', false], ['Remote work is not available', false], ['不支持远程', false], ['Hybrid', false], ['San Francisco, CA', false], ['', false],
  ]);
});

test('a title says remote only when it sets the word apart', () => {
  all(titleIsRemote, [
    ['Backend Engineer (Fully Remote)', true], ['Backend Engineer (US Remote)', true], ['Backend Engineer – Remote, US', true], ['Backend Engineer - Data Platform - Remote Europe', true],
    ['Backend Engineer, 100% remote', true], ['Remote Backend Engineer', true], ['Backend Engineer Remote', true], ['Fully Remote Support Engineer', true],
    ['No-Code Engineer (Remote)', true], ['Remote - No-Code Engineer', true], ['Support Agent Work From Home', true],
    ['Remote Sensing Engineer', false], ['Engineer, Remote Sensing', false], ['Head of Remote', false], ['Remotely Operated Vehicle Pilot', false],
    ['Backend Engineer (Not Remote)', false], ['Engineer, Distributed Systems', false],
  ]);
});

test("the board's own field decides before any wording", () => {
  assert.equal(isRemote({ workplace: 'Remote', location: 'Berlin' }), true);
  assert.equal(isRemote({ workplace: 'Hybrid', flag: true, location: 'Remote' }), false);
  assert.equal(isRemote({ workplace: 'on-site', title: 'Engineer (Remote)' }), false);
  assert.equal(isRemote({ workplace: 'unspecified', title: 'Engineer (Remote)' }), true);
  assert.equal(isRemote({ flag: false, location: 'Work from Home' }), true, 'a "no" nobody ticked says nothing');
});

test('filters: remote, a remote job open somewhere, and a posting that names no place', () => {
  const now = new Date('2026-12-23');
  const passes = (locations, job) => matchesFilters({ title: 'Backend Engineer', location: '', remote: false, posted: '2026-12-20', ...job }, { locations }, now);
  assert.equal(passes(['remote'], { location: 'New York, NY', remote: true }), true);
  assert.equal(passes(['remote'], { location: 'New York (no remote)' }), false);
  assert.equal(passes(['work from home'], { location: 'Austin, TX', remote: true }), true);
  assert.equal(passes(['Remote, US'], { location: 'Remote - Germany', remote: true }), false);
  assert.equal(passes(['Remote, US'], { location: 'Remote - San Francisco, CA', remote: true }), true);
  assert.equal(passes(['Remote, US'], { location: 'Remote', remote: true }), true, 'it may be open there');
  assert.equal(passes(['San Francisco'], { location: 'Hybrid' }), true, 'only a work model: the place is unknown');
  assert.equal(passes(['remote'], { location: '' }), false);
  assert.equal(passes(['San Francisco'], { location: 'Remote', remote: true }), false);
});
