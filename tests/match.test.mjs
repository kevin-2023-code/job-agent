import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesFilters, strangePlaces, unknownPlaces } from '../scripts/lib/match.mjs';
import { inPlace, readPlaces } from '../scripts/lib/places.mjs';
import { isRemote, placeIsRemote, titleIsRemote } from '../scripts/lib/remote.mjs';
import { hasKeyword } from '../scripts/lib/words.mjs';

const all = (fn, cases) => { for (const [text, want] of cases) assert.equal(fn(text), want, `"${text}" should be ${want}`); };

test('a short word is a word of its own, a long one may sit anywhere', () => {
  all((t) => hasKeyword(t, 'AI'), [
    ['AI Engineer', true], ['Applied AI/ML Engineer', true], ['GenAI Engineer', true], ['AIOps Lead', true], ['AI工程师', true],
    ['Retail Manager', false], ['RETAIL LEAD', false], ['Maintainer', false],
  ]);
  all((t) => hasKeyword(t, 'ML'), [['MLOps Engineer', true], ['HTML Developer', false]]);
  assert.equal(hasKeyword('HTML Engineer', 'ML engineer'), false, 'nor at the start of a phrase');
  all((t) => hasKeyword(t, 'AI engineer'), [['GenAI Engineer', true], ['OpenAI Engineer', true], ['Email Engineer', false]]);
  assert.equal(hasKeyword('AutoML Platform Engineer', 'ml platform'), true);
  all((t) => hasKeyword(t, 'eng'), [['Senior Engineer', true], ['Challenge Lead', false]]);
  assert.equal(hasKeyword('Studios Coordinator', 'iOS'), false);
  assert.equal(hasKeyword('高级算法工程师', '工程师'), true);
  for (const k of ['C++', 'C#', '.NET']) assert.equal(hasKeyword(`Senior ${k} Developer`, k), true, k);
});

test('one word, however it is spaced', () => {
  all((t) => hasKeyword(t, 'backend'), [['Back-End Engineer', true], ['Back End Engineer', true], ['Backend Engineer', true], ['Frontend Engineer', false]]);
  all((t) => hasKeyword(t, 'full stack'), [['Fullstack Engineer', true], ['Full-Stack Developer', true]]);
});

test('one word under its other name', () => {
  all((t) => hasKeyword(t, 'ML engineer'), [['Machine Learning Engineer', true], ['Senior ML Engineer', true], ['HTML Engineer', false]]);
  all((t) => hasKeyword(t, 'Go'), [['Golang Developer', true], ['Go Developer', true], ['Google Cloud Engineer', false], ['Mongo DBA', false]]);
  all((t) => hasKeyword(t, 'senior engineer'), [['Sr. Engineer', true], ['Sr Engineer', true], ['Snr. Engineer', true], ['Junior Engineer', false], ['Semi Senior Engineer', false]]);
  all((t) => hasKeyword(t, 'junior'), [['Jnr Developer', true], ['Jr. Developer', true]]);
  all((t) => hasKeyword(t, 'semi senior'), [['Desarrollador Semi-Senior', true], ['Senior Developer', false]]);
  all((t) => hasKeyword(t, 'Node.js'), [['NodeJS Developer', true], ['Node Developer', true]]);
  assert.equal(matchesFilters({ title: 'Sr. Data Engineer' }, { title_exclude: ['senior'] }), false);
  assert.equal(matchesFilters({ title: 'Data Engineer' }, { title_exclude: 'senior' }), true, 'a filter without its brackets');
});

const placed = (cases) => { for (const [want, list] of Object.entries(cases)) all((t) => inPlace(t, want), list); };

test('a place answers to its other names, and a country to its cities and states', () => {
  placed({
    US: [
      ['San Francisco', true], ['NYC Office', true], ['Austin, TX', true], ['Seattle, Washington', true], ['Remote, U.S.', true], ['U.S Remote', true], ['Remote - USA', true],
      ['Springfield, IL', true], ['Springfield IL', true], ['US-CA-Menlo Park', true], ['Costa Mesa, CA (OC-00)', true], ['Bellingham, WA - Hub', true], ['TX', true],
      ['Remote US PA', true], ['Austin, TX 78701', true], ['San Juan, PR', true], ['1530 FM 973 Taylor, TX, USA', true], ['12 N 1st St, San Jose, CA', true],
      ['Sydney, Australia', false], ['Berlin, DE', false], ['Tbilisi, Georgia', false], ['Toronto, ON, CA', false], ['Usca, La Libertad, Peru', false],
    ],
    'United States': [['Boston, MA', true], ['Toronto, Canada', false]],
    California: [['San Diego, CA', true], ['Palo Alto', true], ['CA - Corona', true], ['Vancouver, Canada', false], ['Tijuana, Baja California, Mexico', false]],
    CA: [['San Diego, California', true], ['Chicago, IL', false]],
    'new york': [['NYC', true], ['Brooklyn', true], ['Buffalo, NY', true], ['Sunnyvale, CA', false]],
    'New York, NY': [['New York City', true], ['Midtown, New York', true], ['Buffalo, NY', false], ['Buffalo, New York', false]],
    Washington: [['Washington, DC', true], ['Seattle, WA', true], ['Vancouver, Washington, United States', true], ['Boston', false]],
    'Washington, DC': [['Washington, D.C.', true], ['Washington, United States', true], ['Seattle, Washington', false], ['Renton, Washington', false]],
    'Washington DC': [['Washington, DC (Hybrid)', true], ['Renton, Washington', false]],
    UK: [['London', true], ['London, England', true], ['London, gb', true], ['Belfast', true], ['Sydney, New South Wales', false], ['Kyiv, Ukraine', false]],
    Germany: [['Berlin', true], ['Berlin, Deutschland', true], ['Köln-Bonn', true], ['DE - Hamburg', true], ['10245 Berlin', true], ['Munich, BY, DE', true], ['Val-de-Marne, France', false]],
    Canada: [['Toronto, CA', true], ['Waterdown, ON, CA', true], ['Remote (CAN)', true], ['Québec', true], ['New Brunswick, NJ', true], ['San Diego, CA', false]],
    India: [['Bengaluru', true], ['Pune, IND', true], ['IN-Mumbai', true], ['Indianapolis, Indiana', false], ['Indianapolis, IN', false]],
    Munich: [['München', true]],
    Zurich: [['Zürich', true]],
    Shanghai: [['上海市', true]],
    Japan: [['東京都中央区', true]],
    'Austin, TX': [['Austin', true], ['austin tx', true], ['Austin, Texas', true], ['Dallas, TX', false]],
    'Los Angeles': [['LA', true], ['LA, CA', true], ['New Orleans, LA', false]],
    'Bay Area': [['Sunnyvale', true], ['San Diego', false]],
    'Bosnia and Herzegovina': [['Sarajevo', true], ['Sarajevo, Bosnia and Herzegovina', true]],
  });
});

test('the short names people give a city, and the cities a name for an area takes in', () => {
  placed({
    California: [['SoCal', true], ['Mt View', true]], 'New York, NY': [['Queens', true], ['Long Island City, NY', true], ['Long Island, NY', false]], 'New York': [['Long Island', true]], Pennsylvania: [['Philly', true]],
    'Fort Worth': [['Ft. Worth, TX', true], ['DFW', true]], Dallas: [['DFW Metroplex', true], ['Dallas/Fort Worth', true]], Illinois: [['Chicagoland', true]], Minnesota: [['Twin Cities', true]],
    Raleigh: [['Research Triangle Park, NC', true], ['RTP, NC', true], ['Charlotte, NC', false]], Seattle: [['Puget Sound', true]], Canada: [['GTA', true]], 'Washington, DC': [['District of Columbia', true]], Texas: [['DFW', true]],
  });
});

test('a place asked for in Chinese, Japanese or Korean, and written in English by the board', () => {
  placed({
    美国: [['New York, NY', true], ['Remote - US', true], ['Toronto, ON', false]],
    加拿大: [['Toronto, ON', true], ['San Diego, CA', false]],
    加州: [['San Diego, CA', true], ['Austin, TX', false]],
    纽约: [['NYC', true], ['New York, NY', true], ['Boston', false]],
    旧金山湾区: [['Sunnyvale', true], ['San Diego', false]],
    欧洲: [['Berlin', true], ['EMEA', true], ['Austin, TX', false]],
    '德国柏林': [['Berlin', true], ['Munich', false]],
    台灣: [['Taipei', true]],
    アメリカ: [['Seattle, WA', true]],
    미국: [['Seattle, WA', true]],
    海湾: [['Sunnyvale', false]],
  });
});

test('a code that is a city as well', () => {
  placed({
    'Los Angeles': [['NYC, LA', true], ['New York, San Francisco, LA', true], ['SF / LA', true], ['Hybrid - LA', true], ['Baton Rouge, LA', false], ['Metairie, LA', false]],
    Louisiana: [['Monroe, LA', true], ['Alexandria, LA', true], ['NYC, LA', false]],
    'New York, NY': [['NY', true], ['SF/NY', true], ['Remote - USA - NY', true], ['Albany, NY', false]],
    'Washington, DC': [['DC', true], ['Hybrid, DC', true], ['US-DC-Remote', true], ['Arlington, VA (DC Metro)', true], ['Washington DC Metro Area', true], ['Arlington, VA', false]],
    Pennsylvania: [['US-PA-Malvern', true], ['Remote US PA', true]],
    Seattle: [['SEA', true], ['SEA, SF, NYC, CHI', true], ['US-SEA', true], ['Sea Point, Cape Town', false], ['SEA - Singapore', false], ['SEA (Jakarta, Bangkok)', false]],
    Chicago: [['US-SF-HQ, US-NYC, US-CHI', true]],
    Canada: [['TOR', true]],
    Denver: [['DEN', true], ['Den Haag', false]],
    Singapore: [['SEA', true], ['SEA - Singapore', true], ['SEA, NYC', false], ['APAC', true], ['EMEA', false]], // a city and a country
  });
});

test('one name in several places: what stands beside it decides, else it may be any of them', () => {
  placed({
    'London, UK': [['London', true], ['London, New York', true], ['London, Ontario', false]],
    'Portland, OR': [['Portland', true], ['Portland, OR (Hybrid)', true], ['Portland, ME', false]],
    Georgia: [['Atlanta, GA', true], ['Tbilisi, Georgia', true], ['Austin, TX', false]],
    France: [['Paris', true], ['Paris, Texas', false], ['Brest', true]],
    Netherlands: [['Utrecht, UT, Netherlands', true], ['Zeist, UT, Netherlands', true]],
    Utah: [['Utrecht, UT, Netherlands', false], ['Zeist, UT, Netherlands', false]],
    'Greenville, SC': [['Greenville, SC', true], ['Greenville, NC', false]],
  });
});

test('a town named like a city or a country elsewhere is where its state says', () => {
  placed({
    Ireland: [['Dublin', true], ['Dublin, IE', true], ['Dublin, OH', false], ['Dublin, CA', false]],
    Canada: [['Vancouver, BC', true], ['Vancouver, WA', false], ['Toronto, Ontario, CA', true], ['Ontario, CA', true]],
    California: [['Toronto, Ontario, CA', false], ['San Carlos, CA, US - CA - SC Road', true], ['Ontario, CA', true]], // the province, or the city east of Los Angeles
    Lebanon: [['Beirut, Lebanon', true], ['Lebanon, NH', false]],
    Netherlands: [['Eindhoven, NB', true], ['Holland, MI, United States', false]],
    Pennsylvania: [['Fort Washington, Pennsylvania', true], ['Fort Washington, PA', true]],
    'Washington State': [['Fort Washington, Pennsylvania', false], ['Fort Washington, PA', false]],
    Georgia: [['New York, NY, GA', true], ['New York, NY', false]],
    // A country's own two letters, or a US state's: the city counts either way.
    Italy: [['Milano, MI', true]],
    Germany: [['Berlin, BE', true]],
    Australia: [['Perth, WA', true], ['Parramatta NSW', true]],
    // The rest of the line can settle it.
    US: [['Perth WA / Australia', false], ['Perth, WA, Australia; Seattle, WA', true], ['METROPOLITANA DE SANTIAGO, Chile', false]],
  });
});

test('several places in one line', () => {
  const read = (text) => readPlaces(text).map((p) => [...new Set(p.places.map((q) => q.part ?? q.country))].join('|') || (p.area ? 'area' : '?'));
  assert.deepEqual(read('London / Berlin; Remote - US'), ['gb-eng', 'de', 'us']);
  assert.deepEqual(read('San Francisco, CA, London, UK'), ['us-ca', 'gb-eng']);
  assert.deepEqual(read('US, Canada'), ['us', 'ca']);
  assert.deepEqual(read('California, US'), ['us-ca']);
  assert.deepEqual(read('Astoria, NY, New Jersey'), ['us-ny', 'us-nj']);
  assert.deepEqual(read('EMEA - Germany - Berlin'), ['de'], 'the region is only the wider name');
  assert.deepEqual(read('Europe, Serbia, Poland'), ['area', 'rs', 'pl']);
  assert.deepEqual(read('Grand Est, France'), ['?', 'fr'], 'no time zone beside a country');
  assert.deepEqual(read('US > New York > Fishkill'), ['us-ny', '?']);
  assert.deepEqual(read('42.656498775'), ['?']);
  for (const nowhere of ['Hybrid', 'Multiple Locations', 'Remote, Worldwide', 'HQ', 'N/A', '']) assert.deepEqual(read(nowhere), [], nowhere);
});

test('a region holds its countries, and a country is in its regions', () => {
  placed({
    Deutschland: [['Bundesweit', true], ['Remote (deutschlandweit)', true], ['schweizweit', false]],
    Germany: [['EMEA', true], ['Europe', true], ['EU', true], ['DACH', true], ['APAC', false], ['Nordics', false], ['EMEA - Paris', false]],
    US: [['North America', true], ['Americas', true], ['NAMER (US, Canada)', true], ['LATAM', false], ['EMEA', false]],
    Europe: [['Berlin', true], ['London', true], ['EMEA', true], ['Tokyo', false]],
    EU: [['Madrid', true], ['London', false], ['Europe', true]],
    'Latin America': [['São Paulo', true], ['North America', false]],
  });
});

test('remote in the words boards use, and not when they deny it', () => {
  all(placeIsRemote, [
    ['Remote', true], ['US-Remote', true], ['Work from Home', true], ['WFH', true], ['Telecommute', true], ['Homeoffice möglich', true], ['Télétravail', true],
    ['Teletrabajo', true], ['Praca zdalna', true], ['远程', true], ['フルリモート', true], ['Virtual Location - CA', true], ['Remote, no travel', true],
    ['Homeoffice - ohne Vorkenntnisse', true], ['US (remotely)', true],
    // Not for some people or in some places: it is remote for the others.
    ['Remote (not available in Colorado)', true], ['Remote (not open to CA residents)', true], ['Remote (not eligible for visa sponsorship)', true],
    ['Remote work not available for this role', false], ['Remote not available at this time', false],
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
  assert.equal(passes(['hybrid'], { location: 'Berlin (Hybrid)' }), true, 'a filter that names no place is looked up as text');
});

test('filters: a remote job open to a region, a state or an unnamed area', () => {
  const passes = (wanted, location) => matchesFilters({ title: 'Engineer', location, remote: true }, { locations: [wanted] });
  const cases = {
    'Remote, Germany': [['Remote - EMEA', true], ['Remote - Europe', true], ['Remote (EU)', true], ['Remote - Global', true], ['World Wide - Remote', true], ['Remote (CET +/- 2 hours)', true], ['Munich', true], ['Remote - US', false], ['Remote - APAC', false], ['Remote - UK', false]],
    'Remote, US': [['Remote - NA', true], ['Remote (EST)', true], ['San Francisco or Remote', true], ['Remote - California', true], ['Remote - East Coast', true], ['Remote - Zone A', true], ['Remote, India, APAC', false], ['Remote, Canada, CA', false]],
    'Remote, New York': [['Remote - US', true], ['Remote - East Coast', true], ['Austin, TX', true], ['Remote - California', false]],
    'Remote, UK': [['Remote - EU', false], ['Remote - Europe', true]],
    Berlin: [['Remote - EMEA', false], ['Remote', false]],
  };
  for (const [wanted, list] of Object.entries(cases)) all((t) => passes(wanted, t), list);
});

test('postings left out because nobody can tell where they are', () => {
  const job = (location, title = 'Engineer') => ({ title, location, remote: false });
  const jobs = [job('Entenhausen'), job('Entenhausen'), job('Entenhausen', 'Cook'), job('Berlin'), job('Paris'), job('Hybrid')];
  assert.deepEqual(unknownPlaces(jobs, { title_include: ['engineer'], locations: ['Germany'] }), [{ place: 'Entenhausen', postings: 2 }]);
  assert.deepEqual(unknownPlaces(jobs, { locations: ['Berlin', 'Remote, US'] }), [], 'a filter for cities says which');
  assert.deepEqual(unknownPlaces(jobs, { locations: ['Germany', 'Entenhausen'] }), []);
  assert.deepEqual(unknownPlaces([job('Entenhausen; London, UK'), job('Remote-Friendly (Travel-Required) | London, UK'), job('Hub - London')], { locations: ['Germany'] }), [{ place: 'Entenhausen; London, UK', postings: 1 }], 'one of several');
  assert.deepEqual(unknownPlaces(jobs, {}), []);
});

test('a place in the filters that no posting writes and nobody knows', () => {
  const jobs = ['Berlin', 'Entenhausen', 'Hybrid'].map((location) => ({ location }));
  assert.deepEqual(strangePlaces(jobs, ['Germny', 'Germany', 'Entenhausen', 'Remote', 'Remote, Germny', 'hybrid', '德国', 'EMEA', 'SF']), ['Germny', 'Remote, Germny']);
});
