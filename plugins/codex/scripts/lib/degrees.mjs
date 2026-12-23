// The degrees a line names, and whether a record has one. A degree is its level, its kind and its
// subject, however it is written: "M.S.", "MSc" and "Master of Science" are one.

import { HAN, MONTH, inHan } from './figures.mjs';
import { inPlace } from './places.mjs';
import { fold, inText, tidy } from './words.mjs';

const DEGREES = [
  ['bachelor science', "bachelor(?:'?s)? of sciences?|b\\.\\s?sc?\\.?|bsc"], ['bachelor arts', "bachelor(?:'?s)? of arts|b\\.\\s?a\\.?"], ['bachelor engineering', "bachelor(?:'?s)? of engineering|b\\.?\\s?eng\\.?"],
  ['bachelor technology', "bachelor(?:'?s)? of technology|b\\.?\\s?tech\\.?"], ['bachelor business', "bachelor(?:'?s)? of business administration|b\\.?b\\.?a\\.?"], ['bachelor', "bachelor(?:'?s)?(?: degrees?)?|bachelor(?:abschluss|studium|studiengang)s?"],
  ['master science', "master(?:'?s)? of sciences?|m\\.\\s?sc?\\.?|msc"], ['master arts', "master(?:'?s)? of arts|m\\.\\s?a\\.?"], ['master engineering', "master(?:'?s)? of engineering|m\\.?\\s?eng\\.?"],
  ['master technology', "master(?:'?s)? of technology|m\\.?\\s?tech\\.?"], ['master business', "master(?:'?s)? (?:of|in) business administration|m\\.?b\\.?a\\.?"],
  ['master', "master'?s(?: degrees?)?|master degrees?|master(?:abschluss|studium|studiengang)s?|(?<!scrum )master(?= (?:in|of) (?!(?:an?|the|my|our|its|this|that|all|one) ))|master(?= [\\p{L}-]*(?:ik|ie|schaft|schaften|schaftslehre|wesen|bau|kunde|recht|medizin)(?!\\p{L}))"],
  ['doctor candidate', '(?:ph\\.?\\s?d\\.?|doctoral)[ -](?:candidate|student)|doktorand(?:in)?'],
  ['doctor', 'ph\\.?\\s?d\\.?|d\\.?phil\\.?|doctorate|doctor of philosophy|doctoral degree|promoviert\\p{L}*|doktor(?:titel|grad|arbeit)|dr\\.[ -]?(?:rer|ing|phil|med|jur|oec)\\.?(?: ?(?:nat|pol|soc|hum)\\.?)?'],
  ['associate', "associate(?:'?s)? degree|associate of (?:applied )?(?:science|arts)"], ['law', 'j\\.\\s?d(?!\\.? power)\\.?|juris doctor'], ['diplom', 'diplom(?:abschluss|studium|studiengang|arbeit)?|dipl\\.'],
];
// Chinese and Japanese ones say no kind, and the subject stands before: "计算机硕士".
const HAN_DEGREES = [['doctor candidate', '博士(?:研究)?生|博士在[读読讀]|博士候[选選]'], ['doctor', '博士(?![后後伦倫])'], ['master', '[硕碩]士(?:研究生)?|研究生(?=[学學][历歷]|[毕畢][业業])|修士'], ['bachelor', '[学學]士|本科'], ['associate', '大[專专]|[专專]科(?![医醫门門])']];
const HAN_DEGREE = new RegExp(HAN_DEGREES.map(([, re]) => `(${re})`).join('|'), 'gu');
// "浙大" before a subject.
const HAN_SHORT_SCHOOL = new RegExp(`^[${HAN}]{1,3}大(?![数數类類])(?=[${HAN}]{2})`, 'u');
// "我拥有工商管理硕士学位": the subject is 工商管理.
const hanSubject = (before) => (new RegExp(`[${HAN}]{2,20}$`, 'u').exec(before)?.[0] ?? '')
  .replace(/^.*(?:[拥擁持]有|[获獲]得?|取得|攻[读讀]|[毕畢][业業]于?|[学學硕碩博]士|大[学學]|[学學]院|全日制|本科|[是为為的了在读讀有])/, '').replace(HAN_SHORT_SCHOOL, '').replace(/^(?:以及|[和及與与并曾])/, '');
const DEGREE = new RegExp(`(?<![\\p{L}\\p{N}.])(?:${DEGREES.map(([, re]) => `(${re})`).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const SHORT = /(?<![\p{L}\p{N}.])(?:BS|BA|MS|MA)(?![\p{L}\p{N}])/gu;
const SHORT_KIND = { BS: 'bachelor science', BA: 'bachelor arts', MS: 'master science', MA: 'master arts' };
// "mit dem Master", "nach meinem Bachelor": alone after its article it is a degree in German.
const IN_ARTICLE = /(?<=(?<!\p{L})(?:[Mm]it|[Nn]ach|[Ii]m|[Ee]inen|[Dd]e[nm]|[Mm]eine[nm]|[Zz]um|[Vv]om|[Aa]ls) )(?:Master|Bachelor)(?![\p{L}-]| of | gemerg)/gu;
// "die Promotion in Physik" is a doctorate in German, and a new title in English.
const PROMOTION = /(?<!\p{L})Promotion(?= (?:in|an|am|über|zum Dr)(?!\p{L}))/gu;
const GERMAN = /[äöüß]|(?<!\p{L})(?:und|mit|für|von|bei|ich|der|die|das|dem|den|zur|zum|im)(?!\p{L})/iu;
const SCHOOL = /universit|college|institute|school|academy|hochschule|politecnic|polytechnic|ecole/;
const SUBJECTS = { cs: 'computer science', ee: 'electrical engineering', math: 'mathematics', maths: 'mathematics', econ: 'economics' };

// What may follow a degree and is no subject: "MSc First Class", "B.S. May 2021", "Boston, MA Remote".
const ASIDE = /^(?:[bm]|ph|der|die|das|dem|den|m\.?sc|b\.?sc|mba|oxon|cantab|first|second|distinction|honou?rs?|hons|summa|magna|cum|degree|candidate|student|program|graduate|expected|thesis|with|from|at|present|current|remote|hybrid|on|onsite|united|usa|area|office|metro|an?|the|my|our|this|that)$/;
const isSubject = (s) => { const [first] = fold(s).split(/[ -]/); return !SCHOOL.test(fold(s)) && !ASIDE.test(first) && !MONTH.has(first); };
const STATES = { MA: 'Massachusetts', MS: 'Mississippi' };
const PRODUCTS = /^[ -](?:office|sql|excel|word|power|project|teams|access|windows|dynamics|visio|share ?point|outlook|exchange|azure|visual|copilot|fabric|intune|dos|365|stack|certified|partner|technolog)/i;

const AMOUNT = /(?<!(?:19|20)\d)\d\s?$/; // "200 ms", and not "2019 MS"
// "200 MS" is a time, "MS Office" a product and "Boston, MA" a place; "MS in Physics", "an MS", "MA Economics" are degrees.
function isDegree(code, before, after) {
  if (AMOUNT.test(before) || (code === 'MS' && PRODUCTS.test(after)) || (code === 'BA' && /(?:analysts? \(|(?:^|\s)as an?\s)$/i.test(before))) return false;
  const town = STATES[code] && /(\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,2}),? $/u.exec(before)?.[1];
  if (town && !SCHOOL.test(fold(town)) && inPlace(town, STATES[code])) return false;
  if (/^\s+(?:in|of)\s+\p{L}/iu.test(after)) return true;
  const next = /^(?: |\s*\()(\p{Lu}[\p{L}-]*)/u.exec(after)?.[1];
  if (/^\s*\((?!\d)/.test(after)) return !next || /^(?:hons|oxon|cantab)/i.test(next) || isSubject(next);
  if (/\p{L}[,.]?\s$/u.test(before) && !/(?:^|\s)(?:an?|my|and|or|with|&)\s$/i.test(before)) return /,\s$/.test(before) && /^ \p{Lu}\p{Ll}/u.test(after) && isSubject(next);
  return true;
}
// "Series B tech", "$5 M tech budget" are no B.Tech.
const isWord = (raw, before) => /^[BM] (?:tech|eng)$/.test(raw) || (/^[BM] (?:tech|eng)$/i.test(raw) && (AMOUNT.test(before) || /(?:series|[$€£])\s?$/i.test(before)));

const STOP = 'from|at|with|by|on|to|for|while|where|which|who|that|plus|then|after|before|is|was|degree|diploma|program(?:me)?|student|candidate|graduate[d]?|expected|summa|magna|cum|first|hons|honou?rs|distinction|minor|major|an|am|mit|bei|von|habe';
// What follows a comma may be the school as well: it is looked up on its own.
const SUBJECT = new RegExp(`^\\)?(?:\\s+(?:degree|diploma))?(?:\\s*\\((?:[Hh]ons?\\.?|[Oo]xon|[Cc]antab)\\)|\\s+[Hh]ons?\\.?(?!\\p{L}))?(?:\\s*[:(–—-])?\\s*(?:(?:in|of|der|des|im)\\s+(?=\\p{L})|(?=\\p{Lu}))([\\p{L}][\\p{L}&' -]*?)(?=\\s+(?:${STOP})(?!\\p{L})|\\s+(?:and|und|&)\\s+\\p{Ll}|\\s*[,;|·•()–—.\\n\\d]|\\s*$)`, 'u');
// German writes what someone is, and a capital marks where the subject ends: "promovierte Physikerin mit".
const IN_GERMAN = /^(?:promo|diplom|dipl\.|doktor)|(?:abschluss|studium|studiengang)s?$/i;
const SUBJECT_DE = /^(?: ?[-:(–] ?| )(?:(?:in|der|des|im) )?(\p{Lu}[\p{L}-]+(?: \p{Lu}[\p{L}-]+)*)/u;

/** The degrees of one line: { raw, start, end, level, kind, subject, han }. */
export function degrees(line) {
  const text = line.replace(/[’‘]/g, "'");
  const found = [...text.matchAll(DEGREE)].map((m) => ({ at: m.index, raw: m[0], is: DEGREES[m.slice(1).findIndex((g) => g !== undefined)][0] })).filter((d) => !isWord(d.raw, text.slice(0, d.at)));
  for (const m of text.matchAll(HAN_DEGREE)) found.push({ at: m.index, raw: m[0], is: HAN_DEGREES[m.slice(1).findIndex((g) => g !== undefined)][0], han: hanSubject(text.slice(0, m.index)) });
  for (const m of text.matchAll(SHORT)) if (isDegree(m[0], text.slice(0, m.index), text.slice(m.index + 2))) found.push({ at: m.index, raw: m[0], is: SHORT_KIND[m[0]] });
  if (GERMAN.test(text)) {
    for (const m of text.matchAll(PROMOTION)) found.push({ at: m.index, raw: m[0], is: 'doctor' });
    for (const m of text.matchAll(IN_ARTICLE)) if (!found.some((d) => d.at === m.index)) found.push({ at: m.index, raw: m[0], is: m[0].toLowerCase() });
  }
  return found.sort((a, b) => a.at - b.at).map(({ at, raw, is, han }) => {
    const [level, kind = ''] = is.split(' ');
    if (han !== undefined) return { han: true, raw: han + raw, start: at - han.length, end: at + raw.length, level, kind, subject: han };
    const after = text.slice(at + raw.length);
    const m = /^dr/i.test(raw) && !/^ (?:in|der) /.test(after) ? null : (IN_GERMAN.test(raw) ? SUBJECT_DE : SUBJECT).exec(after); // "Dr. phil. Kim Ito"
    const subject = m && isSubject(m[1]) ? m[1].trim() : '';
    return { raw: `${raw}${subject ? after.slice(0, m[0].length) : ''}`.trim(), start: at, end: at + raw.length + (subject ? m[0].length : 0), level, kind, subject };
  });
}

// On file: that level, that kind when the draft gives one, and the subject on the same line, or on the
// next ones when a line holds the degree alone. "M. A. Khan" is a name: it backs only itself.
export function hasDegree(r, { level, kind, subject }) {
  const s = tidy(subject);
  const names = s.split(/ (?:and|und) /);
  const near = (d, name) => inText(d.near, name) || (SUBJECTS[name] && inText(d.near, SUBJECTS[name])) || Object.entries(SUBJECTS).some(([short, long]) => long === name && inText(d.near, short))
    || (/^(?:doctor|diplom)$/.test(level) && !inHan(name) && name.length > 5 && d.near.includes(name.slice(0, 6))); // "Diplom-Informatikerin", "promovierte Physikerin"
  return r.degrees.some((d) => d.level === level && (kind ? d.kind === kind : d.kind !== 'candidate')
    && (s ? !d.name || tidy(d.subject) === s : !d.name) && (!s || names.every((name) => near(d, name))));
}
