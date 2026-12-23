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
const HAN = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}';
const inHan = (s) => new RegExp(`[${HAN}]`, 'u').test(s);

const EN = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const WORDS = new Map([
  ...EN.map((w, i) => [w, i + 1]), ...TENS.map((w, i) => [w, (i + 2) * 10]), ['dozen', 12],
  // Records may be in another language than the draft.
  ...['zwei deux dos due dois duas twee', 'drei trois tres tre drie', 'vier quatre cuatro quattro quatro', 'funf cinq cinco cinque vijf', 'sechs seis sei zes',
    'sieben siete sette sete zeven', 'acht huit ocho otto oito', 'neun neuf nueve nove negen', 'zehn dix diez dieci dez tien', 'elf onze undici', 'zwolf douze doce dodici twaalf']
    .flatMap((group, i) => group.split(' ').map((w) => [w, i + 2])),
  ...'zwanzig dreissig vierzig funfzig sechzig siebzig achtzig neunzig'.split(' ').map((w, i) => [w, (i + 2) * 10]),
]);
const wordRe = (list) => `(?<![A-Za-z\\u00c0-\\u024f-])(?:(?:${TENS.join('|')})[- ](?:${EN.slice(0, 9).join('|')})|${list.join('|')})(?!${letter})`;
// In a draft, small counts in words ("two reasons") say nothing about the candidate, but years do.
const DE = 'vier fünf sechs sieben acht neun zehn elf zwölf zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig'.split(' ');
const YEARS = '(?:one|two|three|zwei|drei)(?=[ -](?:years?|jahre?n?)(?![a-z]))';
const HAN_DIGITS = '零〇一二两兩三四五六七八九十百千';
const HAN_COUNT = `(?<=百分之)[${HAN_DIGITS}]+|(?<![${HAN_DIGITS}第数几幾]|大[学學]|本科)(?:[二两兩三](?=[倍年])|(?=[${HAN_DIGITS}]*[四五六七八九十百千])[${HAN_DIGITS}]+(?=[多余餘]?(?:[万萬亿億倍人名位个個家次项項款台条條篇]|年(?![制级級]))))`;
const DRAFT_NUM = new RegExp(`${DIGITS}|${wordRe([...EN.slice(3), ...TENS, 'dozen', ...DE, YEARS])}|${HAN_COUNT}`, 'gi');
const ANY_WORD = wordRe([...WORDS.keys(), ...DE, 'três']);
const RECORD_NUM = new RegExp(`${DIGITS}|${ANY_WORD}|[${HAN_DIGITS}]+`, 'gi');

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

// "二十五" is 25, "三百二十" 320, "二〇二一" 2021.
const hanNumber = (s) => {
  const digit = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const unit = { 十: 10, 百: 100, 千: 1000 };
  if (!/[十百千]/.test(s)) return Number([...s].map((c) => digit[c]).join(''));
  let [sum, last] = [0, null];
  for (const c of s) [sum, last] = c in unit ? [sum + (last ?? 1) * unit[c], null] : [sum, digit[c]];
  return sum + (last ?? 0);
};

// What a number may stand for: "1.200" is 1200 in Berlin and 1.2 in Boston. A version has none.
function valuesOf(raw) {
  const word = fold(raw);
  if (WORDS.has(word)) return [WORDS.get(word)];
  if (/^[a-z]/.test(word)) return [word.split(/[- ]/).reduce((n, w) => n + (WORDS.get(w) ?? 0), 0)];
  if (!/\d/.test(raw)) return [hanNumber(raw)];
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
    const share = /百分之$/.exec(before)?.[0] ?? '';
    if ((tail = PERCENT.exec(after)?.[0] ?? '') || share) kind = 'percent';
    else if ((tail = TIMES.exec(after)?.[0] ?? '')) kind = 'times';
    else if (lead || trail) { kind = `money${currency((lead || trail).trim())}`; tail = trail; }
    const glued = !cut && !tail && new RegExp(`^${letter}`).test(after) && !UNIT.test(after);
    if (!records && (named || glued)) continue;
    const values = valuesOf(m[0]).filter(Number.isFinite);
    if (!values.length) continue;
    found.push({
      raw: `${share}${lead}${m[0]}${cut}${tail}`.trim(), start: m.index - lead.length, end: m.index + m[0].length + cut.length + tail.length,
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
const GROWTH = [[/\b(?:doubl(?:ed|ing|e)|twofold|verdoppel(?:t|te|n)|twice)\b|翻了?(?:倍|一?番)|[长長升高加]了?一倍/i, 'times 2'], [/\b(?:tripl(?:ed|ing|e)|threefold|verdreifach(?:t|te|en))\b/i, 'times 3'], [/\b(?:quadrupl(?:ed|ing|e)|fourfold|vervierfach(?:t|te|en))\b|翻了?[两兩]番/i, 'times 4'],
  [/\b(?:tenfold|zehnfach)/i, 'times 10'], [/\b(?:halv(?:ed|ing)|half|halbier(?:t|te|en))\b|[减減]半|一半/i, 'percent 50'], [/\bzero|\bnull\b|零/i, 'plain 0']];
// In a draft these are figures as well ("twice a week" and "half the team" are not).
const GREW = /\b(?:(?<x2>doubled|doubling|twofold|verdoppelte?)|(?<x3>tripled|tripling|threefold|verdreifachte?)|(?<x4>quadrupled|quadrupling|fourfold|vervierfachte?)|(?<x10>tenfold|zehnfach)|(?<half>halved|halving|halbierte?))\b|(?<h2>翻了?(?:倍|一?番)|[长長升高加]了?一倍)|(?<h4>翻了?[两兩]番)|(?<h50>[减減]半|[低少短降]了?一半)/gi;
const GREW_BY = { x2: 'times 2', x3: 'times 3', x4: 'times 4', x10: 'times 10', half: 'percent 50', h2: 'times 2', h4: 'times 4', h50: 'percent 50' };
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
const YEAR_MONTH = `(?:${YEAR}[-./](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])[-./]${YEAR})`;
const FROM_TO = new RegExp(`(?<=(?<!\\d)${YEAR_MONTH})-(?=${YEAR_MONTH}(?!\\d))`, 'g'); // "2018.07-2021.02"

// The line's dates, and the line with them taken out (same length). A day is never a claim.
function dates(line) {
  const found = [];
  const take = (raw, index, year, months) => { found.push({ raw: raw.trim(), start: index, year: Number(year), months: months.filter((m) => m >= 1 && m <= 12) }); return blank(raw); };
  const rest = line.replace(FROM_TO, '–')
    .replace(/(?<!\p{L})(\p{L}{3,10})\.? ?['’](\d{2})(?!\d)/gu, (all, word, yy, at) => (MONTH.has(fold(word)) ? take(all, at, `${yy > 60 ? 19 : 20}${yy}`, [MONTH.get(fold(word))]) : all)) // "Jul '18"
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
const PHONES = [/\+\d(?:[\d().-]|\s(?!\s)){6,}\d/g, /\(\d{2,5}\)\s?\d(?:[\d.-]|\s(?!\s)){4,}\d/g, /(?<!\d)\d{3}[-. ]\d{3}[-. ]\d{4}(?!\d)/g, /(?<!\d)1[3-9]\d[- ]\d{4}[- ]\d{4}(?!\d)/g, /(?<![\d.,])0\d{1,4}[ /.-]\d(?:[\d.-]| (?! )){4,}\d/g, /(?<![\d.,])\d{10,}(?!\d)/g];
const linkId = (s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/[.,;:/]+$/, '');
const phoneId = (s) => s.replace(/\D/g, '').slice(-9);
const DATED = new RegExp(`(?<!\\d)${YEAR_MONTH}(?!\\d)`); // "04.2017-02.2019" is no phone number

function contacts(line) {
  const found = [];
  let rest = line;
  const take = (re, kind, of) => { rest = rest.replace(re, (all, ...a) => { if (kind === 'phone' && DATED.test(all)) return all; found.push({ raw: all.trim(), start: a.find(Number.isInteger), id: `${kind} ${of(all)}` }); return blank(all); }); };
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

// "使用Terraform搭建" reads "使用 Terraform 搭建".
const apart = (s) => s.replace(new RegExp(`(?<=[${HAN}])(?=[A-Za-z0-9])|(?<=[A-Za-z0-9+#])(?=[${HAN}])`, 'gu'), ' ');
const json = (s) => { if (!/^\s*[[{]/.test(s)) return undefined; try { return JSON.parse(s); } catch { return undefined; } };
// The résumé in an answer that has more in it: the job a title was read from backs no title of theirs.
const resumeIn = (v) => partOf(v, 'resume', 'object');
function partOf(v, key, type) {
  if (typeof v === 'string') return partOf(json(v), key, type);
  if (!v || typeof v !== 'object') return undefined;
  if (v[key] && typeof v[key] === type) return v[key];
  for (const x of Object.values(v)) { const found = partOf(x, key, type); if (found) return found; }
  return undefined;
}
// `get_resume` answers in JSON, all on one line: here a paragraph for each thing it lists, its texts side
// by side ("Rice University | M.S. | Statistics | 2021"), so that a degree has its own subject.
function unfolded(text) {
  const whole = json(text);
  if (whole === undefined) return text;
  const out = [];
  const isText = (v) => typeof v === 'string';
  const walk = (v) => {
    if (isText(v)) out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      const values = Object.values(v);
      if (values.some(isText)) out.push(values.filter(isText).join(' | '));
      values.filter((x) => !isText(x)).forEach(walk);
    }
  };
  walk(resumeIn(whole) ?? whole);
  return out.join('\n\n');
}
const linesOf = (text) => text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\r\n?/g, '\n').split('\n');

/** A draft as text. What tailor_resume or write_cover_letter answered is JSON: here its résumé as a CV, or its letter. */
export function draftText(text) {
  const answer = json(text);
  if (answer === undefined) return text;
  const r = resumeIn(answer) ?? (Array.isArray(answer.experience) ? answer : null);
  if (!r) return partOf(answer, 'letter', 'string') ?? unfolded(text);
  const side = (...values) => values.filter((v) => typeof v === 'string' && v.trim()).join(' · ');
  const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
  const degree = ({ degree: d = '', field: f = '' }) => (inHan(d) ? `${f}${d}` : `${d} ${f}`);
  return [
    `# ${r.contact?.name ?? ''}`, side(r.contact?.location, r.contact?.email, r.contact?.phone, ...list(r.links).map((l) => l?.url)), side(r.headline),
    '## Summary', r.summary ?? '',
    '## Experience', ...list(r.experience).flatMap((x) => [`### ${side(x.title, x.company, x.location)}`, side(x.start, x.end), x.summary ?? '', ...list(x.highlights).map((h) => `- ${h}`)]),
    '## Projects', ...list(r.projects).flatMap((x) => [`### ${side(x.name)}`, x.description ?? '', x.link ?? '', ...list(x.highlights).map((h) => `- ${h}`)]),
    '## Education', ...list(r.education).map((x) => `- ${side(degree(x), x.school, x.start, x.end, x.gpa && `GPA ${x.gpa}`)}`),
    '## Skills', list(r.skills).join(', '),
  ].join('\n');
}

// The language of a text, told by its small words: '' when there are too few to tell. A CV written in
// another language than the records names the same things in other words.
const SMALL = Object.entries({ en: 'the and with for from by of to', de: 'und mit fur von bei der die das im zur zum', fr: 'et avec pour les des une dans sur', es: 'y con para los las una del por', pt: 'e com para os as uma da do' })
  .map(([language, words]) => [language, new Set(words.split(' '))]);
export function languageOf(text) {
  const count = (re) => text.match(re)?.length ?? 0;
  if (count(new RegExp(`[${HAN}]`, 'gu')) > count(/\p{L}/gu) * 0.15) return 'zh/ja';
  const words = fold(text).match(/\p{L}+/gu) ?? [];
  const [first, second] = SMALL.map(([language, small]) => [language, words.filter((w) => small.has(w)).length]).sort((a, b) => b[1] - a[1]);
  return first[1] >= 5 && first[1] >= second[1] * 2 ? first[0] : '';
}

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
// Chinese and Japanese ones say no kind, and the subject stands before: "计算机硕士".
const HAN_DEGREES = [['doctor candidate', '博士(?:研究)?生|博士在[读読讀]|博士候[选選]'], ['doctor', '博士(?![后後伦倫])'], ['master', '[硕碩]士(?:研究生)?|研究生(?=[学學][历歷]|[毕畢][业業])|修士'], ['bachelor', '[学學]士|本科'], ['associate', '大[专專]|[专專]科(?![医醫门門])']];
const HAN_DEGREE = new RegExp(HAN_DEGREES.map(([, re]) => `(${re})`).join('|'), 'gu');
// "我拥有工商管理硕士学位": the subject is 工商管理.
const hanSubject = (before) => (new RegExp(`[${HAN}]{2,20}$`, 'u').exec(before)?.[0] ?? '')
  .replace(/^.*(?:[拥擁持]有|[获獲]得?|取得|攻[读讀]|[毕畢][业業]于?|[学學硕碩博]士|大[学學]|[学學]院|全日制|本科|[是为為的了在读讀有])/, '').replace(/^(?:以及|[和及与與并曾])/, '');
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
  for (const m of text.matchAll(HAN_DEGREE)) found.push({ at: m.index, raw: m[0], is: HAN_DEGREES[m.slice(1).findIndex((g) => g !== undefined)][0], han: hanSubject(text.slice(0, m.index)) });
  for (const m of text.matchAll(SHORT)) if (isDegree(text.slice(0, m.index), text.slice(m.index + 2))) found.push({ at: m.index, raw: m[0], is: SHORT_KIND[m[0]] });
  return found.sort((a, b) => a.at - b.at).map(({ at, raw, is, han }) => {
    if (han !== undefined) return { han: true, raw: han + raw, start: at - han.length, end: at + raw.length, level: is.split(' ')[0], kind: is.split(' ')[1] ?? '', subject: han };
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
  if (n.length > 300) return text.includes(n); // no name: a whole line in capitals
  if (!/[a-z0-9]/.test(n)) return new RegExp(spaced(n)).test(text);
  const forms = [n, ...(ALIASES.filter((g) => g.some((a) => squash(a) === squash(n))).flat())];
  if (n.length > 3 && n.endsWith('s')) forms.push(n.slice(0, -1));
  return forms.some((f) => new RegExp(`(?<![a-z0-9])${spaced(f)}(?:e?s)?(?![a-z0-9+#])`).test(text));
}

const HAN_TITLES = '个人(?:简介|信息|总结|优势|概况)|自我(?:评价|介绍)|(?:工作|项目|实习|教育|任职|职业)(?:经历|经验|背景)|(?:专业|技术|核心|相关)?技能(?:清单|特长|证书)?|技术栈|(?:资格)?证书|(?:获奖|荣誉)(?:情况|经历|奖项)?|语言(?:能力)?|職務(?:経歴|要約)|学歴|自己PR|(?:保有)?スキル|資格';
const SKILLS = /skill|technolog|stack|tools|competenc|expertise|proficienc|language|framework|certif|kenntnisse|fahigkeiten|sprachen|langues|idiomas|lingue|habilidades|aptitudes|vaardigheden|技能|技术|技術|语言|スキル|기술/;
// A section's title standing alone on its line, for a CV that marks no headings.
const SECTION = /^(?:(?:professional|work|employment|career|technical|core|key|relevant|selected|other|additional)\s+)*(?:summary|profile|objective|experience|employment|history|education|skills|competenc(?:y|ies)|expertise|technologies|tools|languages|projects|certifications|awards|publications|volunteering|interests)(?:\s+(?:and|&)\s+[a-z]+)?\s*:?$/i;
const HAN_SECTION = new RegExp(`^(?:${HAN_TITLES})\\s*[:：]?$`);
const isSection = (text) => SECTION.test(text) || HAN_SECTION.test(text);
// Between Chinese words a space parts them too, and each may carry its label: "学校：浙江大学  专业：数学".
const split = (s, re) => s.split(re).flatMap((p) => p.split(new RegExp(`(?<=[${HAN}])\\s+(?=[${HAN}])`, 'u')))
  .map((p) => p.trim().replace(new RegExp(`^[${HAN}]{1,6}[:：]\\s*`, 'u'), '')).filter((p) => /\p{L}/u.test(p));
const parts = (s) => split(s, /\s*—{2,}\s*|\s+(?:[—–|·•@]|-{1,3})\s+|\s*[|｜·•;；，、]\s*|,\s+|\s+at\s+|\s*[()（）]\s*/);
const items = (text) => split(text.replace(/^[-*+•]\s+/, '').replace(/^[^,:，：]{1,40}[:：]\s*/, ''), /\s*[,·•|｜;；、，。]\s*|\s+(?:[–—]|-{1,3})\s+|\s*[()（）]\s*/);
// "- Terraform", "Go, Rust, SQL": names and no sentence, under whatever heading. Chinese has no spaces to
// count its words by: there only a section that lists things does ("教育背景").
const HAN_LISTS = /教育|学历|學歷|学歴|证书|證書|资格|資格|获奖|獲獎|荣誉|榮譽|受賞/;
const isList = (text, section) => {
  if (inHan(text) && (!HAN_LISTS.test(section) || /[。！？]/.test(text))) return false;
  const list = items(text);
  return (list.length > 1 || /^[-*+•]\s/.test(text)) && !/\p{Ll}{2}[.!?](?:\s|$)/u.test(text) && list.every((item) => item.split(/\s+/).length <= 4);
};
// "精通 Python 语言，熟悉分布式系统" lists Python and 分布式系统. A longer piece is a sentence.
const HAN_LEVEL = /^(?:精通|熟[练練](?:掌握|使用|[运運]用)?|熟悉|掌握|了解|[擅善][长長]|具[备備有]|能够|有)+\s*|\s*(?:等|[编編]程|[语語]言|[开開][发發]|框架|工具|[经經][验驗]|相[关關]|技[术術])+$/g;
const skillsOf = (text) => items(text).flatMap((item) => {
  if (!inHan(item)) return [item];
  const bare = item.replace(HAN_LEVEL, '');
  return item.match(/(?<![\w.])[A-Za-z][\w.+#/-]*(?: [A-Za-z][\w.+#/-]*)*/g) ?? (bare && bare.length <= 10 ? [bare] : []);
});

// The heading a line is: the title of a section, the candidate's name at the top, or a role.
function headOf(raw) {
  const h = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
  const text = strip(h ? h[2] : raw).trim();
  if (!h && !isSection(text)) return null;
  return { text, section: h?.[1].length === 2 || isSection(text), name: h?.[1].length === 1 };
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
      if (!head) for (const item of skillsOf(text)) yield { line: i, text: item, kind: 'skill' };
    } else if (head || (/^\s*\*\*[^*]+[^*:：]\*\*(?![:：])/.test(raw) && text.length <= 120)) {
      roles = true;
      for (const p of parts(head?.text ?? text)) yield { line: i, text: p, kind: 'role' };
    } else if (section && !roles && isList(text, section)) {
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

// Chinese marks no names, and German marks every noun. What stands in these places is one: "在星河科技任职",
// "担任技术总监", "毕业于浙江大学", "bei Siemens", "bei der Acme GmbH".
const HAN_NAMES = [
  new RegExp(`(?:就职于|任职于|供职于|加入|曾在|目前在|现在|在)\\s?([${HAN}\\w· ]{2,14}?)\\s?(?:工作|任职|担任|就职|实习)`, 'gu'),
  new RegExp(`担任\\s?([${HAN}\\w ]{2,14}?)(?=[，。、；,.;]|一职|期间|\\s*$)`, 'gu'),
  new RegExp(`([${HAN}]{2,20}?(?:大学|学院))`, 'gu'),
];
const BEI = /(?<!\p{L})bei (?:(?:der|dem) (?=(?:\p{Lu}[\p{L}\p{N}&.-]* )+(?:GmbH|AG|SE|KG|Inc|Ltd)))?(\p{Lu}[\p{L}\p{N}&.-]*(?: \p{Lu}[\p{L}\p{N}&-]*)*)/gu;
const NOUN = /^(?:Ihr|Ihnen|Interesse|Bedarf)$|^\S+(?:ung|en|ern|[hk]eit|ion|tests?)$/; // "bei Rückfragen", "bei Planung und Umsetzung"
const NO_NAME = /^(?:大学|学院|贵|一家)|期间|项目|团队|部门|领域|行业|方向|过去|以往|日常|实际|远程|场景|环境|综合性|重点|知名|一流|的$|[该其此校年所]/;
function placedNames(text) {
  const names = HAN_NAMES.flatMap((re) => [...text.matchAll(re)].map((m) => m[1].replace(/(?:股份)?(?:有限)?公司$/, '').trim()))
    .map((name) => (/(?:大学|学院)$/.test(name) ? name.replace(/^.*(?:[读入得自从在于是和与及并曾后我了]|毕业)/, '') : name)) // "我毕业于浙江大学"
    .filter((name) => name.length > 1 && !NO_NAME.test(name));
  return names.concat([...text.matchAll(BEI)].map((m) => m[1]).filter((name) => !NOUN.test(name)));
}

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
      const gap = out.length ? t.text.slice(out.at(-1).at(-1).end, m.index) : '';
      const word = { line: t.line, text: m[0], start: m.index, end: m.index + m[0].length, opens: !before || /[.!?:;•–—(-]$/.test(before), nouns: german || titled };
      if (ORDINARY.has(fold(m[0])) || (/^\p{Lu}{2}$/u.test(m[0]) && before.endsWith(','))) continue; // "Austin, TX"
      if (/\d\s?(?:[KMB]|[万亿])?$/.test(before) && UNIT.test(t.text.slice(m.index))) continue; // "2 TB"
      if (/^ (?:of (?:the )?)?$/.test(gap)) out.at(-1).push({ ...word, gap }); // "Google Cloud Platform", "University of Washington"
      else out.push([word]);
    }
    return out;
  });
  const found = [];
  for (const run of runs) {
    if (known(run.map((w) => (w.gap ?? '') + w.text).join(''))) continue;
    let last = null;
    let maker = '';
    run.forEach((w, i) => {
      const plain = !SHAPED.test(w.text) && !terms.has(tidy(w.text)) && (w.nouns || (w.opens && (!run[i + 1] || VERB.test(w.text))));
      if (MAKERS.has(fold(w.text)) && run[i + 1]) { maker = `${w.text} `; return; }
      if (plain || known(w.text)) { last = null; maker = ''; return; }
      if (last) last.text += `${w.gap}${maker}${w.text}`;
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
  const r = { ids: new Set(), text: '', degrees: [], lines: [], languages: new Set(texts.map(languageOf).filter(Boolean)) };
  for (const text of texts) {
    const lines = linesOf(unfolded(text)); // without its comments: "<!-- never used Rust -->" is no claim to Rust
    r.text += `\n${tidy(lines.join('\n'))}`;
    r.lines.push(...lines);
    const top = lines.findIndex((line) => line.trim() && line.length < 80); // the name, "M. A. Khan"
    lines.forEach((line, i) => {
      for (const d of degrees(apart(strip(line)))) r.degrees.push({ ...d, name: i === top, near: tidy(d.subject ? line : lines.slice(Math.max(0, i - 1), i + 2).join(' ')) });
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

// A letter's greeting and subject are about its reader: "尊敬的张博士：" is no degree either.
const HAN_GREETING = /^\s*(?:尊敬|亲爱|敬爱|致).{0,40}[：:，,]\s*$/;
const TO_READER = new RegExp(`^\\s*(?:dear|hello|hi|to|re|subject|betreff|sehr geehrte|bonjour|madame|estimad[oa])\\b.{0,80}$|${HAN_GREETING.source}`, 'i');
// The name in "2018.07-2021.02 星河科技" and in "Engineer, Jul '18 – Present".
function undated(text) {
  const { found, rest } = dates(text);
  if (!found.length) return text.trim();
  const before = text.slice(0, Math.min(...found.map((d) => d.start))).trim();
  if (/\p{L}/u.test(before)) return before;
  const after = rest.replace(/^[^\p{L}\d]*(?:(?:to|until|present|current|now|today|bis|heute|至今|现在|現在)(?!\p{L})[^\p{L}\d]*)*/iu, '');
  return after.split(/\s{4,}/)[0].trim(); // up to the next date, which left a gap
}
// The names in a title, a school or a skill, without the dates and the degrees, which are looked up on
// their own: "浙江大学计算机硕士 2018 – 2021" names a school.
const NO_CLAIM = /^(?:present|heute|current|today|now|remote|至今|现在|目前|現在)$|^(?:c?gpa|grade|(?:abschluss)?note|绩点)\W*\d/i;
function namesIn(text) {
  const name = undated(text);
  const own = degrees(name);
  if (own.length && !own.some((d) => d.han)) return [];
  return own.reduceRight(([s, ...after], d) => [s.slice(0, d.start), s.slice(d.end), ...after], [name])
    .map((s) => s.replace(/^(?:学历|学位|专业)[:：]?|(?:学历|学位|专业)$/g, '').trim())
    .filter((s) => /\p{L}/u.test(s) && !s.match(EMAIL) && !NO_CLAIM.test(s) && (s === text.trim() || !/^\D?\d/.test(s)));
}
// A product keeps its name in every language ("Terraform", "AWS"), "Leadership" and "Networking" don't.
const TRANSLATED = /(?:ing|tions?|ship|ments?|ics|[iu]ty|ture|work|sis|ness|[ae]nce|ese|ish|ian|german|french|mandarin|korean|databases?|microservices?|algorithms?|systems?|agile)$/i;
const isProduct = (name) => /^\S+$/.test(name) && !inHan(name) && (SHAPED.test(name) || (/^\p{Lu}/u.test(name) && !TRANSLATED.test(name)));

/**
 * What the draft states that no record has. `missing` needs a source; `posting` is in the job
 * posting and in no record (fine about the employer, never about the candidate); `named` are names
 * in the text that no record has: the employer's in a letter, or another word for something a record
 * does have, or an invention. `translated`: the draft is in another language than every record, so its
 * titles, employers, schools and skills are only `named`.
 */
export function checkDraft(text, records, { posting = null, now = new Date() } = {}) {
  const lines = linesOf(text);
  const cv = isCv(lines);
  const near = (i) => strip(lines[i]).trim();
  const language = languageOf(text);
  const translated = language !== '' && records.languages.size > 0 && !records.languages.has(language);
  const out = { cv, translated, counts: { figure: 0, date: 0, contact: 0, degree: 0, role: 0, skill: 0, entry: 0 }, missing: [], posting: [], named: [] };
  const report = (i, raw, kind, inPosting, list = 'missing') => out[inPosting && !cv ? 'posting' : list].push({ line: i + 1, text: raw, kind, near: near(i), ...(inPosting ? { posting: true } : {}) });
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
    for (const d of HAN_GREETING.test(line) ? [] : degrees(apart(strip(line)))) {
      out.counts.degree++;
      // What a posting asks for is no degree of the candidate's.
      if (!hasDegree(records, d)) report(i, d.raw, 'degree', false, translated && records.degrees.some((x) => x.level === d.level && !x.name) ? 'named' : 'missing');
    }
  });

  const prose = [];
  for (const c of cv ? claims(lines) : lines.map((line, i) => ({ line: i, text: TO_READER.test(line) ? '' : strip(line).trim(), kind: 'prose' }))) {
    if (c.kind === 'prose') { prose.push(c); continue; }
    for (const name of namesIn(c.text)) {
      out.counts[c.kind]++;
      // "Go and Python" is two skills.
      const each = inText(records.text, name) || c.kind === 'role' ? [name] : name.split(/\s+(?:and|und|et|y|e|en|&)\s+|\s*\/\s*/i);
      for (const item of each) if (!inText(records.text, item)) report(c.line, item, c.kind, posting && inText(posting.text, item), translated && !isProduct(item) ? 'named' : 'missing');
    }
  }
  // Names in running text, without its degrees and contact details.
  const plain = (t) => degrees(t).reduceRight((line, d) => line.slice(0, d.start) + blank(line.slice(d.start, d.end)) + line.slice(d.end), contacts(t).rest);
  const terms = new Set(posting ? unknownNames(posting.lines.map((t, line) => ({ line, text: strip(t).trim() })), () => false).flatMap((w) => [tidy(w.text), ...tidy(w.text).split(' ')]) : []);
  const seen = new Set();
  const running = prose.map((c) => ({ line: c.line, text: plain(apart(c.text)) }));
  const known = (name) => inText(records.text, name);
  const placed = running.flatMap(({ line, text: t }) => placedNames(t).filter((name) => !known(name)).map((name) => ({ line, text: name })));
  for (const w of [...placed, ...unknownNames(running, known, terms)]) {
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
