// Names that a plain look-up gets wrong, for the fact check: a tool called by an everyday word, a school by its
// initials, a language by its level.

import { HAN, inHan } from './figures.mjs';
import { fold, tidy } from './words.mjs';

// --- tools that are everyday words ----------------------------------------------------------------

const EVERYDAY = new Set(`go r c d rest spring swift rust ruby dart flask express access word teams outlook outreach unity linear notion slack elastic beam spark hive storm helm harness chef puppet
  salt vault consul nomad make ant gin echo fiber crystal sketch premiere segment amplitude fabric ray arrow metal combine room compose bootstrap next remix solid prism sage monday glue aurora
  snowflake drone flux tempo sentry postman lean scheme square zoom canvas blackboard front heap mode hex apollo gong`.split(/\s+/));
export const isEveryday = (word) => EVERYDAY.has(word);
const any = (words) => words.split(' ').map((w) => `[${w[0]}${w[0].toUpperCase()}]${w.slice(1)}`).join('|'); // either case, where the tool's own matters
const OTHER_THINGS = `(?:(?:19|20)\\d\\d|['’]\\d\\d|${any('semester term quarter break cohort class intern interns internship season algebra regression model models programming optimization control controls review reviews management rights requests live')}|[Tt]o[- ][Mm]arket)(?!\\p{L})`;
const NUMBERED = any('series vitamin plan type grade class tier phase category option level round');
/**
 * Does this line name the tool? "Go, Python", "services in go" and "Rust" do; "go-live", "Spring 2017", "R&D",
 * "Series C" and "the rest of the team" don't.
 */
export function namesTool(line, word) {
  const own = `${word[0].toUpperCase()}${word.slice(1)}|${word.toUpperCase()}`;
  const letter = '\\p{Script=Latin}'; // "使用Go开发" names it as well
  const ends = `(?![${letter}\\p{N}&+#'’]|\\.${letter}|-(?:live|to-|getter|ahead|level|suite|squared)|[ -]${OTHER_THINGS})`;
  const verb = `(?= (?:of|to|the|an?|for|at|from|by|off|up|out|on|in|with|sure)(?!${letter}))`; // "Access to", "Make sure", at the start of a sentence
  const said = line.replace(new RegExp(`((?:^|[.!?]\\s)[^\\p{L}\\p{N}]*)(?:${own})${verb}`, 'gu'), '$1');
  return new RegExp(`(?<![${letter}\\p{N}&+#.'’-]|(?:${NUMBERED}) )(?:${own})${ends}(?!\\. \\p{Lu})`, 'u').test(said)
    || new RegExp(`(?:^|[,;:|•·(/，、；：（${HAN}]|(?<!${letter})(?:in|with|using|mit|via))\\s*${word}${ends}(?! (?:of|to)(?!${letter}))|(?<!${letter})(?:and|or|und|oder|&) ${word}(?=\\s*(?:[,;|)/.]|$))`, 'u').test(said);
}

// --- schools --------------------------------------------------------------------------------------

const SCHOOL = /universit|college|institut|school|academy|akademie|hochschule|politecnic|polytechni|ecole/;
const HAN_SCHOOL = new RegExp(`[${HAN}]{2,14}?(?:大学|学院|大學|學院)`, 'gu');
const SMALL = /^(?:of|at|the|for|and|in|fur|der|die|und|zu|de|la|di|del)$/;
/** "University of California, Los Angeles": the comma stands inside the name. */
export const CAMPUS = /(?<!\p{L})(University of \p{Lu}[\p{L} ]{2,20}), (\p{Lu}\p{L}+(?:[ -]\p{Lu}\p{L}+)?)(?!\p{L})/gu;
/** The schools a text names, tidied, each as its words. */
export const schoolsIn = (lines) => lines.flatMap((line) => [
  ...line.replace(CAMPUS, '$1 $2').split(/[|·•,;:()\t]|\s[–—-]\s/).map((piece) => tidy(piece).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !SMALL.test(w))).filter((words) => words.length < 12 && words.some((w) => SCHOOL.test(w))),
  ...(line.match(HAN_SCHOOL) ?? []).map((name) => [name]),
]);
// "UT Austin" for the University of Texas at Austin, "TU Dresden", "Georgia Tech", "Penn State".
function isShort(short, long) {
  let at = 0;
  for (const token of short.split(/[\s-]+/).filter((t) => !SMALL.test(fold(t)))) {
    const t = fold(token);
    const rest = long.slice(at);
    if (/^\p{Lu}{2,6}$/u.test(token) && t.length <= rest.length && [...t].every((c, i) => rest[i][0] === c)) at += t.length;
    else if (t === 'tech' && /^(?:institut|tech|polytech)/.test(rest[0] ?? '')) at += /^institut/.test(rest[0]) ? 2 : 1;
    else if (rest[0] === t || (rest[0]?.startsWith(t) && t.length > (t === 'uni' ? 2 : 3))) at++;
    else return false;
  }
  return at > 1;
}
// "浙大" for 浙江大学: its letters, in order, from the first.
const isShortHan = (short, long) => { let at = 0; for (const c of long) if (c === short[at]) at++; return at === short.length && short[0] === long[0] && /[大院]$/.test(short); };
/** Is this name one of these schools, in its short or its long form? */
export function isSchool(name, schools) {
  if (inHan(name)) return name.length > 1 && name.length < 7 && schools.some(([long]) => inHan(long) && isShortHan(name, long));
  if (name.length > 80) return false;
  return schools.some((long) => !inHan(long[0]) && isShort(name, long));
}
/** The same the other way round: a record that says "UT Austin" for the draft's full name. Two letters alone say too little: "UI". */
const SHORT = /(?<![\p{L}\p{N}])(?:\p{Lu}{2,6}(?: \p{Lu}\p{L}+){0,2}|\p{Lu}\p{L}+ (?:Tech|State|Poly)|Uni \p{Lu}\p{L}+)(?!\p{L})/gu;
export function isSchoolIn(lines, name) {
  const [long] = schoolsIn([name]);
  return !!long && lines.some((line) => (line.match(SHORT) ?? []).some((short) => short.length > 2 && isShort(short, long)));
}

// --- languages people speak -----------------------------------------------------------------------

const TONGUES = ['english|englisch|anglais|ingles|inglese|英语|英文|英語', 'german|deutsch|allemand|aleman|tedesco|德语|德文', 'french|franzosisch|francais|frances|francese|法语|法文', 'spanish|spanisch|espagnol|espanol|castellano|spagnolo|西班牙语',
  'mandarin chinese|chinese|mandarin|chinesisch|chinois|chino|普通话|汉语|中文|国语', 'cantonese|kantonesisch|粤语', 'japanese|japanisch|japonais|japones|日语|日文|日本語', 'korean|koreanisch|coreen|coreano|韩语', 'italian|italienisch|italien|italiano|意大利语',
  'portuguese|portugiesisch|portugais|portugues|葡萄牙语', 'russian|russisch|russe|ruso|俄语', 'dutch|niederlandisch|neerlandais|nederlands|荷兰语', 'polish|polnisch|polonais|polski', 'swedish|schwedisch|suedois|svenska', 'danish|danisch|dansk', 'norwegian|norwegisch|norsk',
  'finnish|finnisch', 'czech|tschechisch', 'greek|griechisch', 'turkish|turkisch|turc|turco', 'arabic|arabisch|arabe|阿拉伯语', 'hebrew|hebraisch', 'hindi|印地语', 'urdu', 'bengali|bangla', 'tamil', 'telugu', 'marathi', 'gujarati', 'punjabi', 'vietnamese|vietnamesisch|越南语', 'thai|泰语',
  'indonesian|bahasa', 'ukrainian|ukrainisch', 'romanian|rumanisch', 'hungarian|ungarisch', 'persian|farsi', 'tagalog|filipino',
  ...'yoruba igbo hausa swahili amharic zulu afrikaans catalan slovak slovenian croatian serbian bosnian bulgarian lithuanian latvian estonian icelandic irish welsh albanian georgian armenian azerbaijani kazakh uzbek malay nepali sinhala malayalam kannada burmese khmer mongolian'.split(' ')];
const LEVELS = [ // from a beginner to a native speaker
  'basics?|beginner|elementary|a1|a2|grundkenntnisse|anfanger|debutant|notions|basico|基础|初级|入门',
  'limited working|intermediate|conversational|working|b1|b2|good|gute?|intermediaire|intermedio|中级|良好|日常|cet-?4|n2|n3',
  'full professional|professional working|professional|fluent(?:ly)?|advanced|proficient|business|c1|c2|fliessend|verhandlungssicher|sehr gute?|courant|fluido|avanzado|流利|熟练|精通|高级|商务|优秀|cet-?6|n1',
  'native(?:ly)?(?: or bilingual)?|mother tongue|bilingual|muttersprach\\p{L}*|langue maternelle|nativo|lengua materna|母语'];
const alone = (words) => `(?<![\\p{Script=Latin}\\p{N}])(?:${words})(?![\\p{Script=Latin}\\p{N}])`;
const TONGUE = new RegExp(TONGUES.map((words) => `(${alone(words)})`).join('|'), 'gu');
const LEVEL = LEVELS.map((words) => `(${alone(words)})`).join('|');
const LEFT = new RegExp(`(?:${LEVEL})(?: (?:or|bis) \\S+)?(?: (?:in|at|level|speaker of|command of|knowledge of|proficiency in|proficiency|spoken|written|and))*\\s*$`, 'u');
const RIGHT = new RegExp(`^\\s*(?:(?:language|skills)\\s*)?[(（:：|,–—-]{0,2}\\s*(?:(?:at|as|auf|level|niveau|my|is|ist|sind|es)[: ]+){0,2}(?:${LEVEL})(?:[^()（）]{0,30}[)）])?`, 'u');
const NO_NOUN = /^(?:\s*(?:$|[^\p{L}\s])|\s+(?:and|or|und|oder|et|y|speaker|language|skills|as|at|in|with|to|for|from|on|is|kenntnisse|sprache))/u; // "advanced German" and not "advanced German engines"
const LINKED = /^\s*(?:[,;、/&+]|and|und|et|y|e|as well as|sowie|,\s*and)\s*$/;
const FILLER = /(?<!\p{L})(?:or|and|und|in|at|level|niveau|language|languages|proficiency|speaker|knowledge|command|of|working|skills|kenntnisse|sprache|spoken|written|wort|schrift|能力|水平|as|ist|is|my|full|limited)(?!\p{L})/gu;
const rankOf = (m) => (m ? m.slice(1).findIndex((g) => g !== undefined) + 1 : 0);
/** The languages of a line, each { tongue, rank, raw }: rank 0 is no level given, 4 a native speaker. */
export function tongues(line) {
  const origin = []; // where each letter of the folded text stands in the line: "ß" gives two
  let text = '';
  for (let i = 0; i < line.length; i++) for (const c of fold(line[i])) { text += c; origin.push(i); }
  origin.push(line.length);
  const found = [];
  for (const m of text.matchAll(TONGUE)) {
    const [start, end] = [m.index, m.index + m[0].length];
    const last = found.at(-1);
    const [left, right] = [NO_NOUN.test(text.slice(end)) ? LEFT.exec(text.slice(last?.end ?? 0, start)) : null, RIGHT.exec(text.slice(end))];
    const linked = last && LINKED.test(text.slice(last.end, start));
    // "German - fluent, English": the level is the one it follows. "Fluent in English and German", "English and German (fluent)": both.
    const own = left ?? right;
    const rank = rankOf(own) || (linked && last.led ? last.rank : 0);
    if (linked && !last.rank && !left && right) last.rank = rank;
    const [from, to] = [left ? start - (text.slice(last?.end ?? 0, start).length - left.index) : start, left || !right ? end : end + right[0].length];
    found.push({ tongue: m.slice(1).findIndex((g) => g !== undefined), rank, led: !!left || (linked && !!last.led), end: to, raw: line.slice(origin[from], origin[to]).trim() });
  }
  return found;
}
/** Is this a language with its level and nothing else: "Native English", "German: B2", "fluent"? */
export const isTongue = (text) => { const s = fold(text); return (TONGUE.test(s) || new RegExp(LEVEL, 'u').test(s)) && !/\p{L}/u.test(s.replace(TONGUE, ' ').replace(new RegExp(LEVEL, 'gu'), ' ').replace(FILLER, ' ')); };
