// How the filters in portals.yml read a posting: is it remote, is it in one of these places,
// does its title hold this word. A posting a filter drops is never seen again, while one let
// through costs a look, so a doubt here is settled in favour of keeping the posting.

// Lower case, accents and ligatures folded: "Zürich" is "zurich", "Télétravail" is "teletravail".
export const fold = (s) => String(s ?? '').normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()
  .replace(/[’‘]/g, "'").replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A word or phrase however it is spaced: "full stack", "full-stack" and "fullstack" are one.
export const spaced = (s) => [...s.replace(/[\s-]+/g, '')].map(escape).join('[\\s-]?');

// The word on its own, so "intern" doesn't find "internal tools".
export function hasWord(text, word) {
  const w = fold(word).trim();
  return w !== '' && new RegExp(`(?:^|[^a-z0-9])${spaced(w)}(?:[^a-z0-9]|$)`).test(fold(text));
}

// "MLOps" reads "ML Ops" and "GenAI" reads "Gen AI", so a short word is still found in them.
const splitCase = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

// A filter's word in a title or a place. A long one may sit anywhere in the text. A short one in
// Latin letters, alone or first in a phrase, may not: "AI" is not in "Retail", "ML engineer" is
// not in "HTML Engineer", "US" is not in "Austin". Two letters are a word of their own; three may
// also start one, so "eng" still finds "Engineer".
export function hasKeyword(text, keyword) {
  const k = fold(keyword).trim();
  if (!k) return false;
  const short = /^[a-z0-9+#.]{1,3}(?![a-z0-9+#.])/.exec(k)?.[0];
  if (short !== k) {
    return (!short && fold(text).includes(k)) || new RegExp(`(?:^|[^a-z0-9])${spaced(k)}`).test(fold(text));
  }
  const re = new RegExp(`(?:^|[^a-z0-9])${escape(k)}${k.length === 3 ? '' : 's?(?:[^a-z0-9]|$)'}`);
  return re.test(fold(text)) || re.test(fold(splitCase(text)));
}

// --- places ----------------------------------------------------------------------------------

// Other names of one place, folded; each group reads both ways. A short name that is also
// something else ("LA" is Louisiana too) is left out.
const SAME_PLACE = [
  'us|usa|united states|united states of america', 'uk|gb|united kingdom|great britain', 'uae|united arab emirates',
  'nyc|new york|new york city', 'sf|san francisco', 'washington dc|washington d c',
  'germany|deutschland', 'austria|osterreich', 'switzerland|schweiz|suisse|svizzera', 'netherlands|nederland|holland',
  'belgium|belgique|belgie', 'spain|espana', 'italy|italia', 'poland|polska', 'sweden|sverige', 'norway|norge',
  'denmark|danmark', 'finland|suomi', 'czechia|czech republic|cesko', 'brazil|brasil', 'turkey|turkiye',
  'munich|munchen', 'cologne|koln', 'nuremberg|nurnberg', 'hanover|hannover', 'vienna|wien', 'geneva|geneve|genf',
  'basel|bale', 'lucerne|luzern', 'brussels|bruxelles|brussel', 'antwerp|antwerpen', 'ghent|gent', 'the hague|den haag',
  'lisbon|lisboa', 'seville|sevilla', 'milan|milano', 'rome|roma', 'turin|torino', 'florence|firenze', 'naples|napoli',
  'venice|venezia', 'warsaw|warszawa', 'krakow|cracow', 'prague|praha', 'copenhagen|kobenhavn', 'gothenburg|goteborg',
  'bucharest|bucuresti', 'bangalore|bengaluru', 'gurgaon|gurugram', 'kyiv|kiev',
  'china|中国', 'hong kong|香港', 'taiwan|台湾|臺灣', 'japan|日本', 'south korea|korea|한국', 'singapore|新加坡',
  'beijing|北京', 'shanghai|上海', 'shenzhen|深圳', 'guangzhou|广州|廣州', 'hangzhou|杭州', 'chengdu|成都', 'taipei|台北|臺北',
  'tokyo|東京|东京', 'osaka|大阪', 'seoul|서울',
].map((g) => g.split('|').map(fold));
const UK_NATIONS = ['england', 'scotland', 'wales', 'northern ireland'];
const US_STATES = Object.fromEntries(('al alabama|ak alaska|az arizona|ar arkansas|ca california|co colorado|ct connecticut|de delaware|'
  + 'fl florida|ga georgia|hi hawaii|id idaho|il illinois|in indiana|ia iowa|ks kansas|ky kentucky|la louisiana|me maine|md maryland|'
  + 'ma massachusetts|mi michigan|mn minnesota|ms mississippi|mo missouri|mt montana|ne nebraska|nv nevada|nh new hampshire|'
  + 'nj new jersey|nm new mexico|ny new york|nc north carolina|nd north dakota|oh ohio|ok oklahoma|or oregon|pa pennsylvania|'
  + 'ri rhode island|sc south carolina|sd south dakota|tn tennessee|tx texas|ut utah|vt vermont|va virginia|wa washington|'
  + 'wv west virginia|wi wisconsin|wy wyoming|dc district of columbia').split('|').map((s) => [s.slice(0, 2), s.slice(3)]));
// What a code after a comma, or a name, says about the country. ", DE" and ", IN" are Germany and
// India at least as often as Delaware and Indiana, and Georgia is a country too.
const US_CODES = Object.keys(US_STATES).filter((c) => c !== 'de' && c !== 'in').join('|');
const US_NAMES = Object.values(US_STATES).filter((n) => n !== 'georgia');

// A place as filters compare it: "U.S." is "us", other punctuation is a space, and a comma stays
// a word of its own ("austin , tx") until `bare` drops it.
const place = (s) => fold(s).replace(/\b(?:[a-z]\.){2,}/g, (m) => m.replace(/\./g, '')).replace(/,/g, ' , ')
  .replace(/[/;:|()[\]•·–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
const bare = (s) => s.replace(/(?:^|\s),(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();

// Does this location name the place the filter asks for, under any of its names? "Germany" finds
// "München, Deutschland", "US" finds "Austin, TX", "California" finds "San Diego, CA".
export function inPlace(location, wanted) {
  const where = place(location);
  const text = bare(where);
  const want = bare(place(wanted));
  if (!want || !text) return false;
  if (hasKeyword(text, want)) return true;
  const named = (n) => (/^[\x20-\x7e]+$/.test(n) ? hasWord(text, n) : text.includes(n));
  const names = SAME_PLACE.find((g) => g.includes(want)) ?? [];
  if (names.some(named)) return true;
  const code = Object.keys(US_STATES).find((c) => US_STATES[c] === want);
  if (code && new RegExp(`(?:^| , )${code}(?: |$)`).test(where)) return true;
  if (US_STATES[want] && named(US_STATES[want])) return true;
  if (names.includes('us') && (new RegExp(` , (?:${US_CODES})(?: |$)`).test(where) || US_NAMES.some(named))) return true;
  if (names.includes('uk') && UK_NATIONS.some(named)) return true;
  // "Austin, TX" in the filter, "Austin" or "Austin, Texas" on the board.
  const [city, ...rest] = String(wanted).split(',');
  return rest.length > 0 && city.trim().length > 3 && inPlace(location, city);
}

// --- remote ----------------------------------------------------------------------------------

// Remote work in the words boards use, folded. "remote" may be part of a longer label
// ("US-Remote"); the others stand on their own.
const REMOTE_WORDS = [
  'work(?:ing)? from (?:home|anywhere)', 'wfh', 'telecommut(?:e|ing)', 'telework(?:ing)?', 'home[- ]?based', 'home[- ]?office',
  'telearbeit', 'mobiles arbeiten', 'ortsunabhangig', 'teletravail', 'a distance', 'teletrabajo', 'teletrabalho', 'a distancia',
  'remot[oa]', 'telelavoro', 'smart working', 'thuiswerk(?:en)?', 'op afstand', 'distansarbete', 'hemarbete', 'pa distans',
  'hjemmekontor', 'fjernarbejde', 'etatyo', 'praca zdalna', 'zdaln(?:ie|a|y)',
];
const REMOTE_CJK = ['远程', '遠程', '远端', '遠端', '居家办公', '居家辦公', '在家办公', '在家工作', 'リモート', '在宅', 'テレワーク', '원격', '재택'].map(fold);
const REMOTE = new RegExp(`remote(?!ly)|(?<![a-z0-9])(?:${REMOTE_WORDS.join('|')})(?![a-z0-9])|${REMOTE_CJK.join('|')}`, 'g');

// "No remote", "not a remote role", "kein Homeoffice"; "Remote: no", "Homeoffice nicht möglich".
// The denial has to be about the word itself: "Homeoffice - ohne Vorkenntnisse" and "Remote,
// no travel" deny something else.
const DENIED_BEFORE = /(?:(?:^|[^a-z0-9])(?:no|not|non|never|without|isn't|kein(?:e|en|er)?|nicht|ohne|pas de|sans|sin|senza|geen|niet|bez|nie)\s*-?\s*(?:(?:a|an|any|fully|full|100 ?%|currently|yet|available for|eligible for|open to|offered as|for)\s+){0,3}|(?:不可|不支持|不接受|不提供|无|無|非)\s*)$/;
const DENIED_AFTER = /^\s*(?:(?:work|working|role|position|option)\s+){0,2}[-–—:(?]*\s*(?:(?:no|nein|non|nee|nie)\s*(?:$|[),.;|/•·(])|(?:is\s+|are\s+)?(?:not|nicht|niet)\s+(?:currently\s+|yet\s+)?(?:possible|available|offered|eligible|allowed|supported|permitted|considered|accepted|an option|open|moglich|vorgesehen|mogelijk)|unavailable|impossible|不可|なし)/;

function remoteMentions(text) {
  const t = fold(text);
  return [...t.matchAll(REMOTE)].map((m) => ({ word: m[0], before: t.slice(0, m.index), after: t.slice(m.index + m[0].length) }))
    .filter((m) => !DENIED_BEFORE.test(m.before) && !DENIED_AFTER.test(m.after));
}

const NOWHERE = /(?:^|[^a-z0-9])(?:virtual|anywhere|worldwide|distributed)(?:[^a-z0-9]|$)/;
export const placeIsRemote = (location) => remoteMentions(location).length > 0 || NOWHERE.test(fold(location));

// A title says it only when it sets the word apart ("(Fully Remote)", "Engineer - Remote, US",
// "100% remote", "Remote Backend Engineer"). In "Remote Sensing Engineer" the word is the job's.
const JOB_WORD = /^\s+(?:sensing|sensors?|support|access|monitoring|operations?|operators?|controls?|controlled|desktop|hands|patient|care|sites?|offices?|services|systems?|diagnostics?|infrastructure|devices?|imaging|inspection|surgery|vehicles?|driving|pilots?|piloting|weapons?|connectivity|proctor(?:ing)?|deposit|start|areas?|communit(?:y|ies)|locations?|camp|mine|mining)(?![a-z0-9])/;
const WHOLLY = /(?:100 ?%|fully|full|completely|permanently|entirely|komplett|voll)\s*$/;
export function titleIsRemote(title) {
  return remoteMentions(title).some(({ word, before, after }) => {
    if (word !== 'remote' || WHOLLY.test(before)) return true; // "work from home", "Homeoffice": never the job's own word
    if (JOB_WORD.test(after)) return false;
    if (!before.trim()) return true;
    if (!after.trim() && !/(?:^|\s)(?:of|for|in|to|and|the)\s*$/.test(before)) return true;
    // Set off by punctuation: "(US Remote)", "- Remote, EMEA", "| Remote".
    const part = /^[\s\S]*(?:[([{|,;:/•·*–—]|(?:^|\s)-|-\s|-$)([^([{|,;:/•·*–—]*)$/.exec(before)?.[1].trim();
    return part === '' || (part !== undefined && part.split(/\s+/).length <= 3 && /^\s*[)\]}|,;:/•·*–—-]/.test(after));
  });
}

/**
 * Is the posting remote? `workplace` is the board's own field ("Remote", "hybrid", "on-site")
 * and decides when it is set; `flag` is a yes/no field, where only a yes says something. Then
 * the location's words, then the title's.
 */
export function isRemote({ workplace, flag, location, title } = {}) {
  const w = String(workplace ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (w === 'remote') return true;
  if (['hybrid', 'onsite', 'inoffice'].includes(w)) return false;
  return flag === true || placeIsRemote(location) || titleIsRemote(title);
}

// What a location says beside remote work, or beside any work model: "Remote - US" is "us",
// "Hybrid" is nothing at all.
const beside = (text) => bare(place(fold(text).replace(REMOTE, ' ').replace(/100 ?%/g, ' ')
  .replace(/\b(?:virtual|anywhere|worldwide|distributed|fully|full|only|first|friendly|or|in|within|from|the|based|jobs?|work|hybrid|on-?site|in-?office|office)\b/g, ' ')));

// --- the filters in portals.yml ----------------------------------------------------------------

// "remote" (in any wording) asks whether the posting is remote, and "Remote, US" also whether it
// is open there: a remote posting that names no place may be.
function matchesPlace(job, wanted) {
  if (!placeIsRemote(wanted)) return inPlace(job.location, wanted) || (!beside(job.location) && !job.remote);
  if (!job.remote && !placeIsRemote(job.location)) return false;
  const where = beside(wanted);
  return !where || !beside(job.location) || inPlace(job.location, where);
}

export function matchesFilters(job, filters = {}, now = new Date()) {
  const inc = filters.title_include ?? [];
  if (inc.length && !inc.some((k) => hasKeyword(job.title, k))) return false;
  if ((filters.title_exclude ?? []).some((k) => hasWord(job.title, k))) return false;
  const locs = filters.locations ?? [];
  if (locs.length && !locs.some((k) => matchesPlace(job, k))) return false;

  const maxAge = Number(filters.max_age_days ?? 0);
  if (maxAge > 0 && job.posted) {
    const ageDays = (now - new Date(job.posted)) / 86_400_000;
    if (ageDays > maxAge) return false;
  }
  return true;
}
