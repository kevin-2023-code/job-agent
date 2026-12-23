// Is everything a draft states in the candidate's own records? Figures, dates, contact details and,
// in a CV, the role lines, the skills and the names in the text are looked up in their files. A
// plain comparison: it finds what no record has, not whether a figure is used for the right thing.

import { fold, spaced } from './words.mjs';

// --- figures ---------------------------------------------------------------------------------

const CURRENCY = '(?:[$€£¥₹₩元円]|(?<![A-Za-z])(?:US|CA|AU|NZ|HK|SG|R)\\$|(?<![A-Za-z])(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|SGD|HKD|INR|JPY|CNY|RMB|PLN|SEK|NOK|DKK|BRL|MXN|ILS)(?![A-Za-z]))';
// "€1.2M" is not "$1.2M". The dollars count as one: a résumé rarely says which.
const currency = (s) => ({ EUR: '€', GBP: '£', INR: '₹', JPY: '¥', CNY: '¥', RMB: '¥', 元: '¥', 円: '¥' }[s] ?? (/\$$|^(?:USD|CAD|AUD|NZD|SGD|HKD)$/.test(s) ? '$' : s));
// "1,200", "1.200", "1 200", "1'200", "12,00,000", then "2.1", "40", "3.11.4".
const DIGITS = '\\d{1,3}(?:([,.\'’\\u00a0\\u202f ])\\d{3})(?:\\1\\d{3})*(?!\\d)(?:[.,]\\d+)?|\\d{1,2}(?:,\\d{2})+,\\d{3}(?!\\d)|\\d+(?:[.,]\\d+)*';
const letter = '[A-Za-z\\u00c0-\\u024f]';

const EN = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const WORDS = new Map([
  ...EN.map((w, i) => [w, i + 1]), ...TENS.map((w, i) => [w, (i + 2) * 10]), ['dozen', 12],
  // Records may be in another language than the draft.
  ...['zwei deux dos due dois duas twee', 'drei trois tres tre drie', 'vier quatre cuatro quattro quatro', 'funf cinq cinco cinque vijf', 'sechs seis sei zes',
    'sieben siete sette sete zeven', 'acht huit ocho otto oito', 'neun neuf nueve nove negen', 'zehn dix diez dieci dez tien', 'elf onze undici', 'zwolf douze doce dodici twaalf']
    .flatMap((group, i) => group.split(' ').map((w) => [w, i + 2])),
]);
const wordRe = (list) => `(?<![A-Za-z\\u00c0-\\u024f-])(?:(?:${TENS.join('|')})[- ](?:${EN.slice(0, 9).join('|')})|${list.join('|')})(?!${letter})`;
// In a draft, small counts in words ("two reasons") say nothing about the candidate.
const DRAFT_NUM = new RegExp(`${DIGITS}|${wordRe([...EN.slice(3), ...TENS, 'dozen'])}`, 'gi');
const ANY_WORD = wordRe([...WORDS.keys(), 'fünf', 'zwölf', 'três']);
const RECORD_NUM = new RegExp(`${DIGITS}|${ANY_WORD}|[一二两兩三四五六七八九十]+[百千]?`, 'gi');

const end = `(?!${letter}|\\d)`;
const SCALES = [
  [new RegExp(`^[ -]?(?:hundred|hundert|cien(?:tos)?|cent[os]?)${end}`, 'i'), [100]],
  [new RegExp(`^(?:[ -]?(?:thousand|tausend|tsd\\.?|mille|mil)|\\s?k)${end}`, 'i'), [1e3]],
  [new RegExp(`^[ -]?(?:millions?|millionen|mio\\.?|millones|milioni|milhões|miljoen|mln|mm)${end}`, 'i'), [1e6]], [new RegExp(`^\\s?M${end}`), [1e6]],
  [new RegExp(`^m${end}`), [1e6, 1]], // "5m" is money or metres
  [new RegExp(`^[ -]?(?:billions?|bn|milliarden|mrd\\.?|milliards?|miliardi|miljard|mld)${end}`, 'i'), [1e9]], [new RegExp(`^\\s?B${end}`), [1e9]],
  [new RegExp(`^ ?(?:lakhs?|lacs?)${end}`, 'i'), [1e5]], [new RegExp(`^ ?crores?${end}`, 'i'), [1e7]],
  [/^\s?(?:千万|千萬)/, [1e7]], [/^\s?(?:百万|百萬)/, [1e6]], [/^\s?十[万萬]/, [1e5]], [/^\s?[亿億]/, [1e8]], [/^\s?[万萬]/, [1e4]], [/^\s?千/, [1e3]], [/^\s?百(?!分)/, [100]],
];
const PERCENT = /^[ \u00a0\u202f-]?(?:%|％|percent(?:age points?)?|per ?cent|pct|pp(?![a-z])|prozent|pour ?cent|por ?ciento|por ?cento|per ?cento|procent|个百分点)/i;
const TIMES = new RegExp(`^(?:[ -]?(?:x|×|fold)${end}|\\s?倍)`, 'i');
const TIMES_WORD = /^ (?:times|mal|fois|veces|vezes|volte|keer)(?![a-z])/i;
const UNITS = 'ms|µs|ns|secs?|mins?|hrs?|days?|mos?|yrs?|[kmgtp]i?b(?:ps|/s)?|[km]?hz|ghz|[qrt]ps|[kmg]w|kg|km|cm|mm|m[2²]|pt|px|bps|st|nd|rd|th|er|ème|\\+|-';
// A capital means something else: "3D", "5G".
const UNIT = { test: (s) => new RegExp(`^(?:${UNITS})(?:/${letter}+)?${end}`, 'i').test(s) || new RegExp(`^[smhdwye](?:/${letter}+)?${end}`).test(s) };

const cjkNumber = (s) => {
  const digit = { 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const unit = { 百: 100, 千: 1000 }[s.at(-1)] ?? 1;
  const [tens, ones] = (unit > 1 ? s.slice(0, -1) : s).split('十');
  return ones === undefined ? (digit[tens] ?? NaN) * unit : ((tens ? digit[tens] : 1) * 10 + (ones ? digit[ones] : 0)) * unit;
};

// What a number may stand for: "1.200" is 1200 in Berlin and 1.2 in Boston. A version has none.
function valuesOf(raw) {
  const word = fold(raw);
  if (WORDS.has(word)) return [WORDS.get(word)];
  if (/^[a-z]/.test(word)) return [word.split(/[- ]/).reduce((n, w) => n + (WORDS.get(w) ?? 0), 0)];
  if (!/\d/.test(raw)) return [cjkNumber(raw)];
  const s = raw.replace(/['’\u00a0\u202f ]/g, '');
  const seps = s.match(/[.,]/g) ?? [];
  if (!seps.length) return [Number(s)];
  if (new Set(seps).size === 2) { // the last one is the decimal point
    const decimal = seps.at(-1);
    return [Number(s.replaceAll(decimal === ',' ? '.' : ',', '').replace(decimal, '.'))];
  }
  const whole = Number(s.replace(/[.,]/g, ''));
  if (seps.length > 1) return /^\d{1,3}(?:[.,]\d{3})+$|^\d{1,2}(?:,\d{2})+,\d{3}$/.test(s) ? [whole] : [];
  const decimal = Number(s.replace(',', '.'));
  return /^[1-9]\d{0,2}[.,]\d{3}$/.test(s) ? [whole, decimal] : [decimal];
}

const id = (kind, value) => `${kind} ${Number(value.toPrecision(12))}`;
const isMoney = (kind) => kind.startsWith('money');

// The figures of one line, each as the readings it allows ("money 1200000"). `records` reads
// generously (digits inside names, numbers in words), a draft strictly.
function figures(line, { records = false } = {}) {
  const found = [];
  for (const m of line.matchAll(records ? RECORD_NUM : DRAFT_NUM)) {
    const before = line.slice(0, m.index);
    let after = line.slice(m.index + m[0].length);
    // "S3", "p99", "GPT-4", "HTTP/2" are names, and so is "5G"; "sub-100ms" is not.
    const named = new RegExp(`${letter}$`).test(before)
      || (new RegExp(`${letter}[-/]$`).test(before) && !/(?:^|[^a-z])(?:sub|over|under|top|near|to|by|the|a|an)-$/i.test(before));
    const scale = SCALES.find(([re]) => re.test(after));
    const cut = scale?.[0].exec(after)[0] ?? '';
    after = after.slice(cut.length);
    let kind = 'plain';
    let tail = '';
    const lead = new RegExp(`${CURRENCY}\\s?$`).exec(before)?.[0] ?? '';
    const trail = new RegExp(`^\\s?${CURRENCY}`).exec(after)?.[0] ?? '';
    if ((tail = PERCENT.exec(after)?.[0] ?? '')) kind = 'percent';
    else if ((tail = TIMES.exec(after)?.[0] ?? '')) kind = 'times';
    else if (lead || trail) { kind = `money${currency((lead || trail).trim())}`; tail = trail; }
    const glued = !cut && !tail && new RegExp(`^${letter}`).test(after) && !UNIT.test(after);
    if (!records && (named || glued)) continue;
    const values = valuesOf(m[0]).filter(Number.isFinite);
    if (!values.length) continue;
    found.push({
      raw: `${lead}${m[0]}${cut}${tail}`.trim(), start: m.index - lead.length, end: m.index + m[0].length + cut.length + tail.length,
      kind, factors: scale?.[1] ?? [1], values, readings: new Set(), alsoPlain: records && TIMES_WORD.test(after), alsoTimes: TIMES_WORD.test(after),
    });
  }
  const read = (f, factors, kind) => { for (const v of f.values) for (const x of factors) f.readings.add(id(kind, v * x)); };
  found.forEach((f, i) => {
    read(f, f.factors, f.kind);
    if (f.alsoTimes) read(f, f.factors, 'times');
    // "10–12%", "$100–150k", "3 to 5 million": both ends share the unit.
    const next = found[i + 1];
    if (!next || !new RegExp(`^\\s?(?:-|–|—|~|to|bis|à|hasta|至|到)\\s?(?:${CURRENCY}\\s?)?$`, 'i').test(line.slice(f.end, next.start + (/^\D*/.exec(next.raw)[0].length)))) return;
    if (f.kind === 'plain' && f.factors[0] === 1) { read(f, next.factors, next.kind); if (next.kind !== 'plain') read(f, [1], next.kind); }
    if (isMoney(f.kind) && next.kind === 'plain') { read(f, next.factors, f.kind); next.kind = f.kind; }
    if (isMoney(f.kind) && isMoney(next.kind) && f.factors[0] === 1) read(f, next.factors, f.kind);
  });
  return found;
}

// Growth in words: "doubled" backs "2x", "halved" backs "50%".
const GROWTH = [[/\b(?:doubl(?:ed|ing|e)|twofold|verdoppel(?:t|te|n)|twice)\b/i, 'times 2'], [/\b(?:tripl(?:ed|ing|e)|threefold|verdreifach(?:t|te|en))\b/i, 'times 3'], [/\b(?:quadrupl(?:ed|ing|e)|fourfold|vervierfach(?:t|te|en))\b/i, 'times 4'],
  [/\b(?:tenfold|zehnfach)/i, 'times 10'], [/\b(?:halv(?:ed|ing)|half|halbier(?:t|te|en))\b/i, 'percent 50'], [/\bzero|\bnull\b|零/i, 'plain 0']];
// In a draft these are figures as well ("twice a week" and "half the team" are not).
const GREW = /\b(?:(?<x2>doubled|doubling|twofold|verdoppelte?)|(?<x3>tripled|tripling|threefold|verdreifachte?)|(?<x4>quadrupled|quadrupling|fourfold|vervierfachte?)|(?<x10>tenfold|zehnfach)|(?<half>halved|halving|halbierte?))\b/gi;
const GREW_BY = { x2: 'times 2', x3: 'times 3', x4: 'times 4', x10: 'times 10', half: 'percent 50' };
const growth = (line) => [...line.matchAll(GREW)].map((m) => ({ raw: m[0], reading: GREW_BY[Object.keys(m.groups).find((k) => m.groups[k])] }));

// --- dates -----------------------------------------------------------------------------------

const MONTHS = ['jan|janv|januar|january|janvier|enero|ene|gennaio|gen|janeiro|januari', 'feb|februar|february|fev|fevr|fevrier|febrero|febbraio|fevereiro|februari',
  'mar|marz|maerz|march|mars|marzo|marco|maart|mrt', 'apr|april|avr|avril|abr|abril|aprile', 'may|mai|mayo|maggio|mag|maio|mei', 'jun|june|juni|juin|junio|giugno|giu|junho',
  'jul|july|juli|juil|juillet|julio|luglio|lug|julho', 'aug|august|aout|agosto|ago|augustus', 'sep|sept|september|septembre|septiembre|settembre|set|setembro',
  'oct|okt|october|oktober|octobre|octubre|ottobre|ott|outubro|out', 'nov|november|novembre|noviembre|novembro', 'dec|dez|december|dezember|decembre|dic|diciembre|dicembre|dezembro']
  .flatMap((g, i) => g.split('|').map((w) => [w, i + 1]));
const MONTH = new Map(MONTHS);
const YEAR = '(?:19[5-9]|20[0-9])\\d';
const blank = (s) => ' '.repeat(s.length);

// The line's dates, and the line with them taken out (same length). A day is never a claim.
function dates(line) {
  const found = [];
  const take = (raw, index, year, months) => { found.push({ raw: raw.trim(), start: index, year: Number(year), months: months.filter((m) => m >= 1 && m <= 12) }); return blank(raw); };
  const rest = line
    .replace(new RegExp(`(?:(?<!\\d)\\d{1,2}(?:st|nd|rd|th|\\.)? (?:of |de )?)?(?<!\\p{L})(\\p{L}{3,10})\\.?,?[ \\u00a0](?:de )?(?:\\d{1,2}(?:st|nd|rd|th)?,? )?(${YEAR})(?!\\d)`, 'giu'), (all, word, y, at) => (MONTH.has(fold(word)) ? take(all, at, y, [MONTH.get(fold(word))]) : all))
    .replace(new RegExp(`(?<![\\d.,/-])(${YEAR})([-/.])(0?[1-9]|1[0-2])(?:\\2\\d{1,2})?(?![\\d]|[.,-]\\d)`, 'g'), (all, y, _s, m, at) => take(all, at, y, [Number(m)]))
    .replace(new RegExp(`(?<![\\d.,/-])(?:(\\d{1,2})[/.-])?(\\d{1,2})[/.-](${YEAR})(?!\\d|[.,-]\\d)`, 'g'), (all, a, b, y, at) => take(all, at, y, [Number(a ?? 0), Number(b)]))
    .replace(new RegExp(`(${YEAR})\\s?年(?:\\s?(\\d{1,2})\\s?月(?:\\s?\\d{1,2}\\s?日)?)?`, 'g'), (all, y, m, at) => take(all, at, y, m ? [Number(m)] : []))
    .replace(new RegExp(`(?<![\\d.,/])(${YEAR})(\\s?[-–—/]\\s?)(\\d{2})(?![\\d%]|[.,]\\d)`, 'g'), (all, y, _s, yy, at) => { take(y, at, y, []); return take(all, at, `${y.slice(0, 2)}${yy}`, []); })
    .replace(new RegExp(`(?<![\\d.,$€£¥/])${YEAR}(?![\\d%]|[.,]\\d|${letter})`, 'g'), (y, at) => take(y, at, y, []))
    .replace(/\d{1,2}\s?月(?:\s?\d{1,2}\s?日)?/g, blank)
    // "5 March", "March 5th"
    .replace(/(?<!\d)\d{1,2}(?:st|nd|rd|th|\.)? (?:of |de )?(\p{L}{3,10})(?!\p{L})/giu, (all, word) => (MONTH.has(fold(word)) ? blank(all) : all))
    .replace(/(?<!\p{L})(\p{L}{3,10})\.? \d{1,2}(?:st|nd|rd|th)?(?![\d%.,]|\s?[\p{L}])/giu, (all, word) => (MONTH.has(fold(word)) ? blank(all) : all));
  return { found, rest };
}

// --- contact details ---------------------------------------------------------------------------

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /(?:https?:\/\/|www\.)[^\s)\]>"'，。]+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|io|dev|org|net|me|ai|co|app|de|fr|uk|ch|eu|xyz|in|cn|page|site|tech)(?:\/[^\s)\]>"'，。]*)?(?![\w-])/g;
const PHONES = [/\+\d[\d\s().-]{6,}\d/g, /\(\d{2,5}\)\s*\d[\d\s.-]{4,}\d/g, /(?<!\d)\d{3}[-. ]\d{3}[-. ]\d{4}(?!\d)/g, /(?<![\d.,])0\d{1,4}[ /.-]\d[\d .-]{4,}\d/g, /(?<![\d.,])\d{10,}(?!\d)/g];
const linkId = (s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/[.,;:/]+$/, '');
const phoneId = (s) => s.replace(/\D/g, '').slice(-9);

function contacts(line) {
  const found = [];
  let rest = line;
  const take = (re, kind, of) => { rest = rest.replace(re, (all, ...a) => { found.push({ raw: all.trim(), start: a.find(Number.isInteger), id: `${kind} ${of(all)}` }); return blank(all); }); };
  take(EMAIL, 'email', (s) => s.toLowerCase());
  take(LINK, 'link', linkId);
  for (const re of PHONES) take(re, 'phone', phoneId);
  return { found, rest };
}

// --- text --------------------------------------------------------------------------------------

// A line without its Markdown, the same length where it matters little: links keep both halves.
const strip = (line) => line.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, '$1 $2 ').replace(/\*\*|__|`/g, '').replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|[.,;:)]|$)/g, '$1');
const NOT_FIGURES = /(?<!\d)24 ?[/x×] ?7(?!\d)|(?<!\d)401 ?\(?k\)?|\d+:\d+/gi;

// Every number, date and contact detail of one line, with what is left of the line.
function readLine(text, opts) {
  const c = contacts(strip(text).replace(NOT_FIGURES, blank).replace(/^\s*\d{1,2}[.)]\s/, blank));
  const d = dates(c.rest);
  return { contacts: c.found, dates: d.found, figures: figures(d.rest, opts), rest: c.rest };
}

const linesOf = (text) => text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\r\n?/g, '\n').split('\n');

// --- degrees -----------------------------------------------------------------------------------

// A degree is its level and kind, however it is written: "M.S.", "MSc" and "Master of Science" are one.
const DEGREES = [
  ['bachelor science', "bachelor(?:'?s)? of sciences?|b\\.\\s?sc?\\.?|bsc"], ['bachelor arts', "bachelor(?:'?s)? of arts|b\\.\\s?a\\.?"], ['bachelor engineering', "bachelor(?:'?s)? of engineering|b\\.?\\s?eng\\.?"],
  ['bachelor technology', "bachelor(?:'?s)? of technology|b\\.?\\s?tech\\.?"], ['bachelor business', "bachelor(?:'?s)? of business administration|b\\.?b\\.?a\\.?"], ['bachelor', "bachelor(?:'?s)?(?: degrees?)?"],
  ['master science', "master(?:'?s)? of sciences?|m\\.\\s?sc?\\.?|msc"], ['master arts', "master(?:'?s)? of arts|m\\.\\s?a\\.?"], ['master engineering', "master(?:'?s)? of engineering|m\\.?\\s?eng\\.?"],
  ['master technology', "master(?:'?s)? of technology|m\\.?\\s?tech\\.?"], ['master business', "master(?:'?s)? (?:of|in) business administration|m\\.?b\\.?a\\.?"], ['master', "master'?s(?: degrees?)?|master degrees?|master(?= (?:in|of) )"],
  ['doctor candidate', '(?:ph\\.?\\s?d\\.?|doctoral)[ -](?:candidate|student)'], ['doctor', 'ph\\.?\\s?d\\.?|d\\.?phil\\.?|doctorate|doctor of philosophy|doctoral degree'],
  ['associate', "associate(?:'?s)? degree|associate of (?:applied )?(?:science|arts)"], ['law', 'j\\.\\s?d\\.?|juris doctor'],
];
const DEGREE = new RegExp(`(?<![\\p{L}\\p{N}.])(?:${DEGREES.map(([, re]) => `(${re})`).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const SHORT = /(?<![\p{L}\p{N}.])(?:BS|BA|MS|MA)(?![\p{L}\p{N}])/gu;
const SHORT_KIND = { BS: 'bachelor science', BA: 'bachelor arts', MS: 'master science', MA: 'master arts' };
const SCHOOL = /universit|college|institute|school|academy|hochschule|politecnic|polytechnic|ecole/;
const SUBJECTS = { cs: 'computer science', ee: 'electrical engineering', math: 'mathematics', maths: 'mathematics', econ: 'economics' };

// "200 MS" is a time and "Boston, MA" a place; "MS in Physics", "an MS", "MA Economics" are degrees.
function isDegree(before, after) {
  if (/\d\s?$/.test(before)) return false;
  if (/^\s+(?:in|of)\s+\p{L}|^\s*\((?!\d)/iu.test(after)) return true;
  if (/\p{L}[,.]?\s$/u.test(before) && !/(?:^|\s)(?:an?|my|and|or|with|&)\s$/i.test(before)) return /,\s$/.test(before) && /^ \p{Lu}\p{Ll}/u.test(after);
  return true;
}

// The degrees of one line: { raw, start, end, level, kind, subject }.
function degrees(line) {
  const text = line.replace(/[’‘]/g, "'");
  const found = [...text.matchAll(DEGREE)].map((m) => ({ at: m.index, raw: m[0], is: DEGREES[m.slice(1).findIndex((g) => g !== undefined)][0] }));
  for (const m of text.matchAll(SHORT)) if (isDegree(text.slice(0, m.index), text.slice(m.index + 2))) found.push({ at: m.index, raw: m[0], is: SHORT_KIND[m[0]] });
  return found.sort((a, b) => a.at - b.at).map(({ at, raw, is }) => {
    const after = text.slice(at + raw.length);
    // What follows a comma may be the school as well: it is looked up on its own.
    const m = /^(?:\s*\(hons?\.?\)|\s+hons?\.?(?!\p{L}))?(?:\s*[:(–—-])?\s*(?:(?:in|of)\s+(?=\p{L})|(?=\p{Lu}))([\p{L}][\p{L}&' -]*?)(?=\s+(?:from|at|with|by|on|to|while|where|which|who|that|plus|then|after|before|is|was)\s|\s+(?:and|und|&)\s+\p{Ll}|\s*[,;|·•()–—.\n\d]|\s*$)/u.exec(after);
    const subject = m && !SCHOOL.test(fold(m[1])) ? m[1].trim() : '';
    const [level, kind = ''] = is.split(' ');
    return { raw: `${raw}${subject ? after.slice(0, m[0].length) : ''}`.trim(), start: at, end: at + raw.length + (subject ? m[0].length : 0), level, kind, subject };
  });
}

// On file: that level, that kind when the draft gives one, and the subject on the same line, or on the
// next ones when a line holds the degree alone. "M. A. Khan" is a name: it backs only itself.
function hasDegree(r, { level, kind, subject }) {
  const s = tidy(subject);
  return r.degrees.some((d) => d.level === level && (kind ? d.kind === kind : d.kind !== 'candidate')
    && (s ? !d.name || tidy(d.subject) === s : !d.name) && (!s || inText(d.near, s) || (SUBJECTS[s] && inText(d.near, SUBJECTS[s])) || Object.entries(SUBJECTS).some(([short, long]) => long === s && inText(d.near, short))));
}

// --- names: roles, employers, skills -------------------------------------------------------------

const ALIASES = [
  'postgres|postgresql', 'k8s|kubernetes', 'js|javascript', 'ts|typescript', 'go|golang', 'c#|csharp', '.net|dotnet', 'mongo|mongodb', 'aws|amazon web services', 'gcp|google cloud|google cloud platform', 'azure|microsoft azure',
  'react|react.js|reactjs', 'node|node.js|nodejs', 'vue|vue.js|vuejs', 'next.js|nextjs', 'express|express.js|expressjs', 'angular|angularjs', 'sklearn|scikit-learn', 'pytorch|torch', 'elasticsearch|elastic',
  'ml|machine learning', 'ai|artificial intelligence', 'nlp|natural language processing', 'llm|large language model', 'ci/cd|continuous integration', 'etl|extract transform load', 'api|application programming interface',
  'senior|sr', 'junior|jr', 'nyc|new york|new york city', 'sf|san francisco', 'us|usa|united states', 'uk|united kingdom',
].map((g) => g.split('|'));
const tidy = (s) => fold(s).replace(/\b(?:[a-z]{1,2}\.){2,}/g, (m) => m.replace(/\./g, '')).replace(/&/g, ' and ').replace(/[*_`"“”]/g, '').replace(/\s+/g, ' ').trim();
const squash = (s) => s.replace(/[\s-]/g, '');

// Is this name in the records, however it is spaced or abbreviated? Latin names stand on their own;
// other scripts have no spaces to go by.
function inText(text, name) {
  const n = tidy(name).replace(/^[^\p{L}\p{N}.]+|[^\p{L}\p{N}+#]+$/gu, '');
  if (!n) return true;
  if (!/[a-z0-9]/.test(n)) return text.includes(n);
  const forms = [n, ...(ALIASES.filter((g) => g.some((a) => squash(a) === squash(n))).flat())];
  if (n.length > 3 && n.endsWith('s')) forms.push(n.slice(0, -1));
  return forms.some((f) => new RegExp(`(?<![a-z0-9])${spaced(f)}(?:e?s)?(?![a-z0-9+#])`).test(text));
}

const SKILLS = /skill|technolog|stack|tools|competenc|expertise|proficienc|language|framework|certif|kenntnisse|fahigkeiten|sprachen|langues|idiomas|lingue|habilidades|aptitudes|vaardigheden|技能|技术|技術|语言|スキル|기술/;
// A section's title standing alone on its line, for a CV that marks no headings.
const SECTION = /^(?:(?:professional|work|employment|career|technical|core|key|relevant|selected|other|additional)\s+)*(?:summary|profile|objective|experience|employment|history|education|skills|competenc(?:y|ies)|expertise|technologies|tools|languages|projects|certifications|awards|publications|volunteering|interests)(?:\s+(?:and|&)\s+[a-z]+)?\s*:?$/i;
const parts = (s) => s.split(/\s+(?:[—–|·•@]|-{1,3})\s+|\s*[|·•;]\s*|,\s+|\s+at\s+|\s*[()]\s*/).map((p) => p.trim()).filter((p) => /\p{L}/u.test(p));
const items = (text) => text.replace(/^[-*+•]\s+/, '').replace(/^[^,:]{1,40}:\s*/, '').split(/\s*[,·•|;、，]\s*|\s+(?:[–—]|-{1,3})\s+|\s*[()]\s*/).map((item) => item.trim()).filter((item) => /\p{L}/u.test(item));
// "- Terraform", "Go, Rust, SQL": names and no sentence, under whatever heading.
const isList = (text) => {
  const list = items(text);
  return (list.length > 1 || /^[-*+•]\s/.test(text)) && !/\p{Ll}{2}[.!?](?:\s|$)/u.test(text) && list.every((item) => item.split(/\s+/).length <= 4);
};

// The heading a line is: the title of a section, the candidate's name at the top, or a role.
function headOf(raw) {
  const h = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
  const text = strip(h ? h[2] : raw).trim();
  if (!h && !SECTION.test(text)) return null;
  return { text, section: h?.[1].length === 2 || SECTION.test(text), name: h?.[1].length === 1 };
}
const isCv = (lines) => lines.some((l) => /^##\s/.test(l)) || lines.filter((l) => headOf(l)?.section).length > 1;

function* claims(lines) {
  let section = '';
  let roles = false; // the section names its roles, so its bullets are about them
  for (const [i, raw] of lines.entries()) {
    const head = headOf(raw);
    if (head?.section || head?.name) { [section, roles] = [head.section ? fold(head.text) : '', false]; continue; }
    const text = strip(raw).trim();
    if (!text) continue;
    if (SKILLS.test(section)) {
      if (!head) for (const item of items(text)) yield { line: i, text: item, kind: 'skill' };
    } else if (head || (/^\s*\*\*[^*]+[^*:]\*\*(?!:)/.test(raw) && text.length <= 120)) {
      roles = true;
      for (const p of parts(head?.text ?? text)) yield { line: i, text: p, kind: 'role' };
    } else if (section && !roles && isList(text)) {
      for (const item of items(text)) if (!/^\D?\d/.test(item)) yield { line: i, text: item, kind: 'entry' }; // "7 years" is a figure
    } else {
      yield { line: i, text, kind: 'prose' }; // the line under the name as well: a title there is a claim
    }
  }
}

// Words in running text that look like a name: a capital inside a sentence, or a shape no plain
// word has ("PostgreSQL", "AWS", "Node.js"). German capitalises every noun and some lines every word:
// there only the second sort counts.
const NAME = /(?<![\p{L}\p{N}.+#/-])(?:\p{Lu}[\p{L}\p{N}]*|\p{Ll}+\p{Lu}[\p{L}\p{N}]*|\.NET)(?:[.+#&/-]?[\p{L}\p{N}]+)*(?:\+\+|#)?/gu;
const SHAPED = /\p{Lu}.*\p{Lu}|\p{Ll}\p{Lu}|[\p{L}][.+#]|\d/u;
const ORDINARY = new Set(`i i'm i've i'd i'll present english cv monday tuesday wednesday thursday friday saturday sunday regards best kind warm yours sincerely thanks thank
  email phone mobile tel website portfolio address location linkedin github`.split(/\s+/).concat([...MONTH.keys()]));
const GERMAN = /(?<!\p{L})(?:und|mit|für|von|bei|ich|wir|nicht|eine[nmrs]?|zur|zum|im|auf|des|der|das)(?!\p{L})/giu;
// Before a product they are part of its name: "Google Cloud", "Apache Kafka". Alone, a place someone worked.
const MAKERS = new Set(['apache', 'amazon', 'google', 'microsoft']);
const VERB = /ed$|^(?:led|built|rebuilt|cut|ran|wrote|won|drove|grew|took|made|set|kept|taught|sold|held|began|brought|oversaw|spun|put|gave|found|using|with|for|in|at|as|on|from|the|a|an|my|our|your|we|you|this|that|to|and)$/i;

// The names of a text that `known` doesn't know, each as { line, text }. `terms`: names to look for
// where a sentence starts too, where a capital says nothing.
function unknownNames(texts, known, terms = new Set()) {
  const german = new Set(texts.flatMap((t) => t.text.match(GERMAN) ?? []).map(fold)).size > 1;
  const runs = texts.flatMap((t) => {
    const words = t.text.match(/\p{L}[\p{L}\p{N}'’-]*/gu) ?? [];
    const titled = words.length > 4 && words.filter((w) => /^\p{Lu}/u.test(w)).length > words.length * 0.7;
    const out = [];
    for (const m of t.text.matchAll(NAME)) {
      const before = t.text.slice(0, m.index).trimEnd();
      const word = { line: t.line, text: m[0], start: m.index, end: m.index + m[0].length, opens: !before || /[.!?:;•–—(-]$/.test(before), nouns: german || titled };
      if (ORDINARY.has(fold(m[0])) || (/^\p{Lu}{2}$/u.test(m[0]) && before.endsWith(','))) continue; // "Austin, TX"
      if (out.length && t.text.slice(out.at(-1).at(-1).end, word.start) === ' ') out.at(-1).push(word); // "Google Cloud Platform"
      else out.push([word]);
    }
    return out;
  });
  const found = [];
  for (const run of runs) {
    if (known(run.map((w) => w.text).join(' '))) continue;
    let last = null;
    let maker = '';
    run.forEach((w, i) => {
      const plain = !SHAPED.test(w.text) && !terms.has(tidy(w.text)) && (w.nouns || (w.opens && (!run[i + 1] || VERB.test(w.text))));
      if (MAKERS.has(fold(w.text)) && run[i + 1]) { maker = `${w.text} `; return; }
      if (plain || known(w.text)) { last = null; maker = ''; return; }
      if (last) last.text += ` ${maker}${w.text}`;
      else found.push(last = { line: w.line, text: maker + w.text });
      maker = '';
    });
  }
  return found;
}

// --- the check ---------------------------------------------------------------------------------

// Money and a plain count of the same size back each other: "revenue of 1.2 million", "$1.2M".
const loose = (reading) => {
  const [kind, value] = reading.split(' ');
  return Number(value) < 1000 ? [reading] : isMoney(kind) ? [reading, `any ${value}`] : kind === 'plain' ? [reading, `count ${value}`] : [reading];
};
const accepts = (reading) => {
  const [kind, value] = reading.split(' ');
  return isMoney(kind) ? [reading, `count ${value}`] : kind === 'plain' ? [reading, `any ${value}`] : [reading];
};

/** What a set of files states. `texts` are the candidate's records, as text. */
export function readRecords(texts) {
  const r = { ids: new Set(), text: '', degrees: [], lines: [] };
  for (const text of texts) {
    const lines = linesOf(text); // without its comments: "<!-- never used Rust -->" is no claim to Rust
    r.text += `\n${tidy(lines.join('\n'))}`;
    r.lines.push(...lines);
    const top = lines.findIndex((line) => line.trim());
    lines.forEach((line, i) => {
      for (const d of degrees(strip(line))) r.degrees.push({ ...d, name: i === top, near: tidy(d.subject ? line : lines.slice(Math.max(0, i - 1), i + 2).join(' ')) });
    });
    for (const line of lines) {
      const { contacts: c, dates: d, figures: f } = readLine(line, { records: true });
      for (const x of c) r.ids.add(x.id);
      for (const x of d) { r.ids.add(`year ${x.year}`); r.ids.add(id('plain', x.year)); for (const m of x.months) r.ids.add(`month ${x.year}-${m}`); }
      for (const x of f) {
        for (const reading of x.readings) for (const v of loose(reading)) r.ids.add(v);
        if (x.alsoPlain) for (const v of x.values) r.ids.add(id('plain', v));
      }
      for (const [re, reading] of GROWTH) if (re.test(line)) r.ids.add(reading);
    }
  }
  return r;
}

const has = (r, x) => r.ids.has(x);
// Their own site or profile, or a page under it.
const hasLink = (r, x) => has(r, x) || [...r.ids].some((known) => known.startsWith('link ') && known.includes('/') && x.startsWith(`${known}/`));

// A letter's greeting and subject are about its reader.
const TO_READER = /^\s*(?:dear|hello|hi|to|re|subject|betreff|sehr geehrte|bonjour|madame|estimad[oa])\b.{0,80}$/i;

/**
 * What the draft states that no record has. `missing` needs a source; `posting` is in the job
 * posting and in no record (fine about the employer, never about the candidate); `named` are names
 * in the text that no record has: the employer's in a letter, or another word for something a record
 * does have, or an invention.
 */
export function checkDraft(text, records, { posting = null, now = new Date() } = {}) {
  const lines = linesOf(text);
  const cv = isCv(lines);
  const near = (i) => strip(lines[i]).trim();
  const out = { cv, counts: { figure: 0, date: 0, contact: 0, degree: 0, role: 0, skill: 0, entry: 0 }, missing: [], posting: [], named: [] };
  const report = (i, raw, kind, inPosting) => out[inPosting && !cv ? 'posting' : 'missing'].push({ line: i + 1, text: raw, kind, near: near(i), ...(inPosting ? { posting: true } : {}) });
  const soon = (y) => !cv && (y === now.getFullYear() || y === now.getFullYear() + 1); // a letter's own date, a start date

  lines.forEach((line, i) => {
    const r = readLine(line);
    // "[linkedin.com/in/x](https://linkedin.com/in/x)" is one link.
    for (const c of r.contacts.filter((a, n, all) => all.findIndex((b) => b.id === a.id) === n)) {
      out.counts.contact++;
      const known = (x) => (c.id.startsWith('link ') ? hasLink(x, c.id) : has(x, c.id));
      if (!known(records)) report(i, c.raw, 'contact', posting && known(posting));
    }
    for (const d of r.dates) {
      out.counts.date++;
      const known = (x) => (d.months.length ? d.months.some((m) => has(x, `month ${d.year}-${m}`)) : has(x, `year ${d.year}`) || has(x, id('plain', d.year)));
      if (!soon(d.year) && !known(records)) report(i, d.raw, 'date', posting && known(posting));
    }
    for (const f of r.figures) {
      out.counts.figure++;
      const known = (x) => [...f.readings].some((reading) => accepts(reading).some((v) => has(x, v)));
      if (!known(records)) report(i, f.raw, 'figure', posting && known(posting));
    }
    for (const g of growth(strip(line))) {
      out.counts.figure++;
      if (!has(records, g.reading)) report(i, g.raw, 'figure', posting && has(posting, g.reading));
    }
    for (const d of degrees(strip(line))) {
      out.counts.degree++;
      // What a posting asks for is no degree of the candidate's.
      if (!hasDegree(records, d)) report(i, d.raw, 'degree', false);
    }
  });

  const prose = [];
  for (const c of cv ? claims(lines) : lines.map((line, i) => ({ line: i, text: TO_READER.test(line) ? '' : strip(line).trim(), kind: 'prose' }))) {
    if (c.kind === 'prose') { prose.push(c); continue; }
    const name = c.text.replace(new RegExp(`(?:\\p{L}{3,10}\\.? )?${YEAR}.*$`, 'u'), '').trim();
    if (!/\p{L}/u.test(name) || EMAIL.test(name) || /^(?:present|heute|current|today|now|remote)$/i.test(name)) { EMAIL.lastIndex = 0; continue; }
    if (degrees(name).length) continue; // looked up above
    out.counts[c.kind]++;
    const whole = inText(records.text, name);
    // "Go and Python" is two skills.
    const rest = whole || c.kind === 'role' ? [name] : name.split(/\s+(?:and|und|et|y|e|en|&)\s+|\s*\/\s*/i);
    for (const item of rest) if (!inText(records.text, item)) report(c.line, item, c.kind, posting && inText(posting.text, item));
  }
  // Names in running text, without its degrees and contact details.
  const plain = (t) => degrees(t).reduceRight((line, d) => line.slice(0, d.start) + blank(line.slice(d.start, d.end)) + line.slice(d.end), contacts(t).rest);
  const terms = new Set(posting ? unknownNames(posting.lines.map((t, line) => ({ line, text: strip(t).trim() })), () => false).flatMap((w) => [tidy(w.text), ...tidy(w.text).split(' ')]) : []);
  const seen = new Set();
  for (const w of unknownNames(prose.map((c) => ({ line: c.line, text: plain(c.text) })), (name) => inText(records.text, name), terms)) {
    const key = tidy(w.text);
    if (seen.has(key)) continue;
    seen.add(key);
    const theirs = posting && inText(posting.text, w.text);
    out[theirs && !cv ? 'posting' : 'named'].push({ line: w.line + 1, text: w.text, kind: 'name', near: near(w.line), ...(theirs ? { posting: true } : {}) });
  }
  return out;
}

// --- the candidate's files -----------------------------------------------------------------------

// A story grows with every retelling, so its figures count only when its `Figures:` line says
// where they come from; an unmarked one is unverified. The story itself still names things.
export function storyRecords(text) {
  return linesOf(text).map((line) => {
    if (!/^\s*Figures:/i.test(line)) return line.replace(/\d+/g, ' ').replace(new RegExp(ANY_WORD, 'gi'), ' ');
    return line.split(/\s*·\s*/).filter((item) => /\((?:source|stated by)\b/i.test(item)).map((item) => item.replace(/\((?:source|stated by)[^)]*\)/gi, '')).join(' · ');
  }).join('\n');
}

// What the candidate is looking for isn't what they have done: a target title backs no title.
const WISHES = new Set(['targets', 'deal_breakers', 'culture', 'blocked_companies', 'agent', 'follow_ups']);
export function profileRecords(yaml) {
  let wish = false;
  return linesOf(yaml).filter((line) => {
    const key = /^([\w-]+):/.exec(line)?.[1];
    if (key) wish = WISHES.has(key);
    return !wish && !/^\s*#/.test(line);
  }).map((line) => line.replace(/\s#\s.*$/, '')).join('\n');
}

// A line in the career record that says it is not settled backs nothing.
export const careerRecords = (text) => linesOf(text).filter((line) => !/\b(?:unverified|unconfirmed|not confirmed|can't confirm|cannot confirm)\b/i.test(line)).join('\n');
