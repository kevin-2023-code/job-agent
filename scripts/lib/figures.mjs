// The figures and the dates of a line, however they are written: "1.2M" and "1,200,000", "two hundred
// and fifty", "zweihundertfünfzig", "三百二十", "cut by a third", "Jul '18".

import { fold } from './words.mjs';

export const letter = '[A-Za-z\\u00c0-\\u024f]';
export const HAN = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}';
export const inHan = (s) => new RegExp(`[${HAN}]`, 'u').test(s);
export const blank = (s) => ' '.repeat(s.length);

// --- numbers in words ---------------------------------------------------------------------------

const list = (s) => s.split(' ');
const any = (words) => `(?:${words.join('|')})`;
const UNITS = list('one two three four five six seven eight nine');
const TEENS = list('ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen');
const TENS = list('twenty thirty forty fifty sixty seventy eighty ninety');
const DE = list('ein zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn');
const DE_TENS = list('zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig');
// Records may be in another language than the draft: there the words up to twelve.
const OTHERS = ['deux dos due dois duas twee', 'trois tres tre drie', 'quatre cuatro quattro quatro', 'cinq cinco cinque vijf', 'seis sei zes', 'siete sette sete zeven', 'huit ocho otto oito', 'neuf nueve nove negen', 'dix diez dieci dez tien', 'onze undici', 'douze doce dodici twaalf'].map(list);
const counted = (words, value) => words.map((w, i) => [fold(w), value(i)]);
const WORDS = new Map([
  ...counted([...UNITS, ...TEENS], (i) => i + 1), ...counted(TENS, (i) => (i + 2) * 10), ...counted(DE, (i) => i + 1), ...counted(DE_TENS, (i) => (i + 2) * 10), ...OTHERS.flatMap((group, i) => counted(group, () => i + 2)),
  ...['a', 'an', 'eins', 'eine', 'einer', 'einen'].map((w) => [w, 1]), ['dozen', 12], ['hundred', 100], ['thousand', 1000], ['anderthalb', 1.5],
]);

// German writes a number in one word: "fünfundzwanzig", "dreitausendzweihundert".
function inGerman(word) {
  const small = (s) => WORDS.get(s) ?? (/^(.+)und(.+)$/.exec(s)?.slice(1).reduce((n, w) => n + (WORDS.get(w) ?? NaN), 0) ?? NaN);
  const by = (s, name, size, rest) => {
    const i = s.indexOf(name);
    if (i < 0) return rest(s);
    const tail = s.slice(i + name.length).replace(/^und/, '');
    return (i ? rest(s.slice(0, i)) : 1) * size + (tail ? rest(tail) : 0);
  };
  if (/einhalb$/.test(word)) return small(word.slice(0, -7)) + 0.5;
  return by(word, 'tausend', 1000, (s) => by(s, 'hundert', 100, small));
}

// What a word or a phrase stands for; NaN when it is no number ("Jahrhundert").
function wordValue(raw) {
  const w = fold(raw).replace(/[\s-]+/g, ' ').trim();
  if (WORDS.has(w)) return WORDS.get(w);
  if (/^half/.test(w)) return 0.5; // "half a" million
  if (/ and a half$/.test(w)) return wordValue(w.slice(0, -11)) + 0.5;
  const words = w.split(' ').filter((x) => x !== 'and');
  return words.length > 1 ? words.reduce((n, x) => (x === 'hundred' ? n * 100 : n + (WORDS.get(x) ?? NaN)), 0) : inGerman(w);
}

const UNDER_100 = `(?:${any(TENS)}(?:[- ]${any(UNITS)})?|${any([...TEENS, ...UNITS])})`;
const start = '(?<![A-Za-z\\u00c0-\\u024f-])';
const word = (...forms) => `${start}(?:${forms.join('|')})(?!${letter})`;
const LARGE = `(?:hundred|thousand|million|billion|dozen)s?(?!${letter})`;
const PHRASE = word(`(?:an?|${UNDER_100})[- ]hundred(?:(?: and)?[- ]${UNDER_100}|(?=[- ](?:thousand|million|billion)(?!${letter})))`, `${UNDER_100}(?: and a |-and-a-)half`);
// "a million", "half a dozen", "zwei Millionen"; "fivefold", "fünffach", "vierköpfiges Team".
const LED = `${start}(?:half[- ](?:an?[- ])?(?=${LARGE})|(?:an?|one|two|three)(?=[- ]${LARGE})|(?:eine[rn]?|zwei|drei)(?= (?:million|milliarde|dutzend))|${any([...UNITS.slice(1), ...TEENS, ...TENS, 'hundred', 'thousand'])}(?=fold(?!${letter}))|${any([...DE.slice(1), ...DE_TENS, 'hundert', 'tausend'])}(?=(?:fach|köpfig|jährig|monatig|wöchig|tägig|stündig)))`;
const GERMAN = [`${any(DE.slice(0, 9))}und${any(DE_TENS)}`, ...DE.slice(3), ...DE_TENS, `${any(DE.slice(0, 9))}einhalb`, 'anderthalb', '[a-zäöüß]*(?:hundert|tausend)[a-zäöüß]*'];
/** Any number in words, for a text whose figures don't count. */
export const ANY_WORD = `${PHRASE}|${LED}|${word(UNDER_100, 'dozen', ...GERMAN, 'zwei', 'drei', ...OTHERS.flat(), 'três')}`;

// --- figures ------------------------------------------------------------------------------------

const CURRENCY = '(?:[$€£¥₹₩元円]|(?<![A-Za-z])(?:US|CA|AU|NZ|HK|SG|R)\\$|(?<![A-Za-z])(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|SGD|HKD|INR|JPY|CNY|RMB|PLN|SEK|NOK|DKK|BRL|MXN|ILS)(?![A-Za-z]))';
// "€1.2M" is not "$1.2M". The dollars count as one: a résumé rarely says which.
const currency = (s) => ({ EUR: '€', GBP: '£', INR: '₹', JPY: '¥', CNY: '¥', RMB: '¥', 元: '¥', 円: '¥' }[s] ?? (/\$$|^(?:USD|CAD|AUD|NZD|SGD|HKD)$/.test(s) ? '$' : s));
// "1,200", "1.200", "1 200", "1'200", "12,00,000", then "2.1", "40", "3.11.4".
const DIGITS = '\\d{1,3}(?:([,.\'’\\u00a0\\u202f ])\\d{3})(?:\\1\\d{3})*(?!\\d)(?:[.,]\\d+)?|\\d{1,2}(?:,\\d{2})+,\\d{3}(?!\\d)|\\d+(?:[.,]\\d+)*';
// In a draft, small counts in words ("two reasons") say nothing about the candidate, but years do.
const YEARS = '(?:one|two|three|zwei|drei)(?=[ -](?:years?|jahre?n?)(?![a-z]))';
// "a team of three", "led two engineers": how many people is a claim too.
const PEOPLE = '(?<=(?:team|group|crew|squad|staff) of )(?:two|three)|(?<=(?:led|managed?|managing|leading|mentored|mentoring|supervised|supervising|hired|coached|trained|onboarded) )(?:two|three)(?= (?:[a-z-]+ ){0,2}(?:engineers?|developers?|analysts?|designers?|scientists?|people|persons?|reports|interns?|juniors?|members?|employees|staff|students|teams)(?![a-z]))';
const COUNT = `(?:${any(TENS)}(?:[- ]${any(UNITS)})?|${any([...TEENS, ...UNITS.slice(3)])})`;
const HAN_DIGITS = '零〇一二两兩三四五六七八九十百千';
const HAN_COUNT = `(?<=百分之)[${HAN_DIGITS}]+|(?<![${HAN_DIGITS}第数几幾]|大[学學]|本科)(?:[二两兩三](?=[倍年])|(?=[${HAN_DIGITS}]*[四五六七八九十百千])[${HAN_DIGITS}]+(?=[多余餘]?(?:[万萬亿億倍人名位个個家次项項款台条條篇]|年(?![制级級]))))`;
const DRAFT_NUM = new RegExp(`${DIGITS}|${PHRASE}|${LED}|${word(COUNT, 'dozen', ...GERMAN, YEARS, PEOPLE)}|${HAN_COUNT}`, 'gi');
const RECORD_NUM = new RegExp(`${DIGITS}|${ANY_WORD}|[${HAN_DIGITS}]+`, 'gi');

const end = `(?!${letter}|\\d)`;
const SCALES = [
  [new RegExp(`^[ -]?(?:hundred|hundert|cien(?:tos)?|cent[os]?)${end}`, 'i'), [100]], [new RegExp(`^[ -]?(?:dozen|dutzend)${end}`, 'i'), [12]],
  [new RegExp(`^(?:[ -]?(?:thousand|tausend|tsd\\.?|mille|mil)|\\s?k)${end}`, 'i'), [1e3]],
  [/^k(?=[qrt]ps)/i, [1e3, 1]], [/^m(?=[qrt]ps)/i, [1e6, 1]], // "5kRPS"
  [new RegExp(`^[ -]?(?:millions?|millionen|mio\\.?|millones|milioni|milhões|miljoen|mln|mm)${end}`, 'i'), [1e6]], [new RegExp(`^\\s?M${end}`), [1e6]],
  [new RegExp(`^m${end}`), [1e6, 1]], // "5m" is millions, metres or minutes
  [new RegExp(`^[ -]?(?:billions?|bn|milliarden?|mrd\\.?|milliards?|miliardi|miljard|mld)${end}`, 'i'), [1e9]], [new RegExp(`^\\s?B${end}`), [1e9]],
  [new RegExp(`^ ?(?:lakhs?|lacs?)${end}`, 'i'), [1e5]], [new RegExp(`^ ?crores?${end}`, 'i'), [1e7]],
  [/^\s?(?:千万|千萬)/, [1e7]], [/^\s?(?:百万|百萬)/, [1e6]], [/^\s?十[万萬]/, [1e5]], [/^\s?[亿億]/, [1e8]], [/^\s?[万萬]/, [1e4]], [/^\s?千/, [1e3]], [/^\s?百(?!分)/, [100]],
];
// "4m users", "4m monthly active users": these come in millions.
const IN_MILLIONS = /^ (?:(?!(?:from|to|on|in|at|across|is|was|as|versus|vs|and|or|per|for|with|by|of|less|plus)\b)[a-z-]+ ){0,2}(?:users|customers|people|members|players|subscribers|subscriptions|followers|readers|visitors|visits|views|sessions|devices|households|downloads|installs|requests|queries|calls|events|messages|emails|records|rows|documents|files|images|tokens|parameters|transactions|orders|payments|shipments|items|products|listings|euros?|dollars?|pounds?)\b/i;
const PERCENT = /^[ \u00a0\u202f-]?(?:%|％|percent(?:age points?)?|per ?cent|pct|pp(?![a-z])|prozent|pour ?cent|por ?ciento|por ?cento|per ?cento|procent|个百分点)/i;
const TIMES = new RegExp(`^(?:[ -]?(?:x|×|fold|fache?[mnrs]?)${end}|\\s?倍)`, 'i');
const TIMES_WORD = /^ (?:times|mal|fois|veces|vezes|volte|keer)(?![a-z])/i;
const UNITS_OF = 'ms|µs|ns|secs?|mins?|hrs?|days?|wks?|mos?|yrs?|yoe|[kmgtp]i?b(?:ps|/s)?|[km]?hz|ghz|[km]?[qrt]ps|fps|mph|kmh|kph|[kmg]w|kg|km|cm|mm|m[2²]|pts?|px|dpi|ppi|bps|st|nd|rd|th|er|ème|\\+|-';
// A capital means something else: "3D", "5G".
export const UNIT = { test: (s) => new RegExp(`^(?:${UNITS_OF})(?:/${letter}+)?${end}`, 'i').test(s) || new RegExp(`^[smhdwye](?:/${letter}+)?${end}`).test(s) };
// "9 years", "9+ yrs", "9年", "Years with Go: 5": what dates add up to. And "3 months".
const YEARS_OF = new RegExp(`^\\s?\\+?[ -]?(?:(?:years?|yrs?|yoe|jahre?n?|ans|años|anos|anni|jaar)(?!${letter})|[多余餘]?年)`, 'i');
const YEARS_ASKED = /(?:(?<![a-z])years?(?![a-z])|年[限数數]|jahre)[^.!?？\d]{0,60}[:：?？]\s*(?:about |around |over |~)?$/i;
const AT_LEAST = /(?:(?<![a-z])(?:over|more than|at least|above|exceeding|über|mehr als|mindestens|plus de|más de|mais de)|超过|超過|逾)\s*$/i;
const MONTHS_OF = new RegExp(`^\\s?\\+?[ -]?(?:(?:months?|monate?n?|mois|meses|mesi)(?!${letter})|个月)`, 'i');
// "0.8 s" is "800 ms".
const SECONDS = new RegExp(`^\\s?(?:(?:(ms|millisekunden?|milliseconds?)|s|secs?|seconds?|sekunden?)${end}|(毫秒)|秒)`, 'i');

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
  if (/^[a-z]/.test(fold(raw))) return [wordValue(raw)];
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

export const id = (kind, value) => `${kind} ${Number(value.toPrecision(12))}`;
export const isMoney = (kind) => kind.startsWith('money');

// The figures of one line, each as the readings it allows ("money 1200000"). `records` reads
// generously (digits inside names, every number in words), a draft strictly.
export function figures(line, { records = false } = {}) {
  const found = [];
  for (const m of line.matchAll(records ? RECORD_NUM : DRAFT_NUM)) {
    if (m.index < (found.at(-1)?.end ?? 0)) continue; // the "dozen" of "two dozen"
    const before = line.slice(0, m.index);
    let after = line.slice(m.index + m[0].length);
    const digits = /^\d/.test(m[0]);
    const lead = new RegExp(`${CURRENCY}\\s?$`).exec(before)?.[0] ?? '';
    // "S3", "p99", "GPT-4", "HTTP/2" are names, and so is "5G"; "sub-100ms" and "USD200k" are not.
    const named = !lead && (new RegExp(`${letter}$`).test(before)
      || (new RegExp(`${letter}[-/]$`).test(before) && !/(?:^|[^a-z])(?:sub|over|under|top|near|to|by|the|a|an)-$/i.test(before)));
    const scale = SCALES.find(([re]) => re.test(after));
    const cut = scale?.[0].exec(after)[0] ?? '';
    after = after.slice(cut.length);
    let kind = 'plain';
    let tail = '';
    const trail = new RegExp(`^\\s?${CURRENCY}`).exec(after)?.[0] ?? '';
    const share = /百分之$/.exec(before)?.[0] ?? '';
    if ((tail = PERCENT.exec(after)?.[0] ?? '') || share) kind = 'percent';
    else if ((tail = TIMES.exec(after)?.[0] ?? '')) kind = 'times';
    else if (lead || trail) { kind = `money${currency((lead || trail).trim())}`; tail = trail; }
    const glued = digits && !cut && !tail && new RegExp(`^${letter}`).test(after) && !UNIT.test(after);
    if (!records && (named || glued)) continue;
    const values = valuesOf(m[0]).filter(Number.isFinite);
    if (!values.length) continue;
    const readings = new Set();
    const time = !cut && kind === 'plain' && SECONDS.exec(after);
    if (time) for (const v of values) readings.add(id('ms', time[1] || time[2] ? v : v * 1000));
    found.push({
      raw: `${share}${lead}${m[0]}${cut}${tail}`.trim(), start: m.index - lead.length, end: m.index + m[0].length + cut.length + tail.length, kind, values, readings,
      factors: named ? [1] : cut === 'm' && (isMoney(kind) || IN_MILLIONS.test(after)) ? [1e6] : scale?.[1] ?? [1], alsoPlain: records && TIMES_WORD.test(after), alsoTimes: TIMES_WORD.test(after),
      long: kind !== 'plain' || cut ? null : YEARS_OF.test(after) || (/^\+?\s*(?:$|[,;.)])/.test(after) && YEARS_ASKED.test(before)) ? 'years' : MONTHS_OF.test(after) ? 'months' : null, atLeast: AT_LEAST.test(before) || /^\s?\+|^[多余餘]/.test(after),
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

// --- change in words ----------------------------------------------------------------------------

// A change in words is a figure too: "doubled" is 2x, "by a third" is 33%. `said` is a claim wherever it
// stands; `backs` only backs one ("twice a week" and "half the team" claim nothing).
const TO = '(?<=(?:to|help|helped|helping) )';
const fraction = (name, de, is, before = 'by|to|over|nearly|almost|about|around|roughly') => ({
  is: is.map((v) => `percent ${v}`), backs: `(?:an?|one)[- ]${name}|${de}`,
  said: `(?<=(?:${before}) )(?:an?|one)[- ]${name}|(?:an?|one)[- ]${name}(?= (?:of|less|more|fewer|faster|slower|lower|higher|cheaper|smaller|larger|shorter)(?!${letter}))|(?<=um )ein ${de}`,
});
const CHANGES = [
  { is: ['times 2'], said: `doubl(?:ed|ing)|${TO}double(?![- ]?(?:check|click|down|as ))|verdopp(?:el(?:n|t|te|ten|ung)|lung)`, backs: 'double|twice|doppelt\\S*', han: '翻了?(?:倍|一?番)|[长長升高加]了?一倍' },
  { is: ['times 3'], said: `tripl(?:ed|ing)|${TO}triple|verdreifach(?:en|t|te|ten|ung)`, backs: 'triple' },
  { is: ['times 4'], said: `quadrupl(?:ed|ing)|${TO}quadruple|vervierfach(?:en|t|te|ten|ung)`, backs: 'quadruple', han: '翻了?[两兩]番' },
  { is: ['times 5'], said: 'quintupl(?:ed|ing)|verfünffach(?:en|t|te|ten|ung)' }, { is: ['times 10'], said: 'verzehnfach(?:en|t|te|ten|ung)' },
  { is: ['percent 50'], said: `halv(?:ed|ing)|${TO}halve|(?:in|by) half(?!-)|halbier(?:en|t|te|ten|ung)|um die hälfte`, backs: 'half|hälfte', han: '[减減]半|[低少短降]了?一半', hanBacks: '一半' },
  { ...fraction('third', 'drittel', [33, 33.3, 33.33]), han: '三分之一' }, { ...fraction('quarter', 'viertel', [25], 'by|nearly|almost|roughly'), han: '四分之一' }, { ...fraction('fifth', 'fünftel', [20]), han: '五分之一' },
  { is: ['percent 66', 'percent 67', 'percent 66.7', 'percent 66.67'], said: 'two[- ]thirds|zwei drittel', han: '三分之二' }, { is: ['percent 75'], said: 'three[- ]quarters|drei ?viertel', han: '四分之三' },
  { is: ['plain 0'], backs: 'zero|null', hanBacks: '零' },
].map(({ is, said, backs, han, hanBacks }) => {
  const re = (latin, other) => new RegExp([latin.length && `(?<!${letter})(?:${latin.join('|')})(?!${letter})`, ...other].filter(Boolean).join('|') || '(?!)', 'gi');
  return { is, said: re([said].filter(Boolean), [han]), any: re([said, backs].filter(Boolean), [han, hanBacks]) };
});

/** The changes a line puts in words, each with the figures it stands for. `records` takes every mention. */
export const changes = (line, { records = false } = {}) => CHANGES.flatMap(({ is, said, any: every }) => [...line.matchAll(records ? every : said)].map((m) => ({ raw: m[0], start: m.index, is })));

// --- dates --------------------------------------------------------------------------------------

/** The month a word names, in the languages a CV is written in. */
export const MONTH = new Map(['jan|janv|januar|january|janvier|enero|ene|gennaio|gen|janeiro|januari', 'feb|februar|february|fev|fevr|fevrier|febrero|febbraio|fevereiro|februari',
  'mar|marz|maerz|march|mars|marzo|marco|maart|mrt', 'apr|april|avr|avril|abr|abril|aprile', 'may|mai|mayo|maggio|mag|maio|mei', 'jun|june|juni|juin|junio|giugno|giu|junho',
  'jul|july|juli|juil|juillet|julio|luglio|lug|julho', 'aug|august|aout|agosto|ago|augustus', 'sep|sept|september|septembre|septiembre|settembre|set|setembro',
  'oct|okt|october|oktober|octobre|octubre|ottobre|ott|outubro|out', 'nov|november|novembre|noviembre|novembro', 'dec|dez|december|dezember|decembre|dic|diciembre|dicembre|dezembro']
  .flatMap((group, i) => group.split('|').map((w) => [w, i + 1])));
const YEAR = '(?:19[5-9]|20[0-9])\\d';
export const YEAR_MONTH = `(?:${YEAR}[-./](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])[-./]${YEAR})`;
const FROM_TO = new RegExp(`(?<=(?<!\\d)${YEAR_MONTH})-(?=${YEAR_MONTH}(?!\\d))`, 'g'); // "2018.07-2021.02"
const TO_NEXT = '\\s?(?:[-–—~]|to|bis|until|till|through|à|al?|至|到)\\s?';
// "June – August 2019", "06 – 08/2019", "2019年6月-8月", "2019.06-08": the year stands once for both.
const YEAR_ONCE = [
  [new RegExp(`(?<!\\p{L})(\\p{L}{3,10})\\.?(?=${TO_NEXT}(\\p{L}{3,10})\\.?,? ?(${YEAR})(?!\\d))`, 'giu'), (a, b, y) => MONTH.has(fold(b)) && [y, MONTH.get(fold(a))]],
  [new RegExp(`(?<![\\d.,/-])(0?[1-9]|1[0-2])(?=\\s?[-–—]\\s?(0?[1-9]|1[0-2])[/.](${YEAR})(?!\\d))`, 'g'), (a, b, y) => [y, Number(a)]],
  [new RegExp(`(?<=(${YEAR})\\s?年\\s?\\d{1,2}\\s?月${TO_NEXT})(\\d{1,2})\\s?月`, 'g'), (y, m) => [y, Number(m)]],
  [new RegExp(`(?<=(?<!\\d)(${YEAR})[./](?:0?[1-9]|1[0-2])\\s?[-–—]\\s?)(0[1-9]|1[0-2])(?![\\d./-])`, 'g'), (y, m) => [y, Number(m)]],
];
const SHORT = '(0?[1-9]|1[0-2])/(\\d{2})|(0[1-9]|1[0-2])\\.(\\d{2})'; // "03/22", only in a span: alone it is a fraction
const SHORT_SPAN = new RegExp(`(?<![\\d.,/-])(?:${SHORT})(\\s?(?:[-–—]|to|bis)\\s?)(?:(?:${SHORT})(?![\\d/.])|(?=(?:present|current|now|today|heute)(?!${letter})))`, 'gi');

// The line's dates, and the line with them taken out (same length). A day is never a claim.
export function dates(line) {
  const found = [];
  const take = (raw, index, year, months) => { found.push({ raw: raw.trim(), start: index, year: Number(year), months: months.filter((m) => m >= 1 && m <= 12) }); return blank(raw); };
  const century = (yy) => `${yy > 60 ? 19 : 20}${yy}`;
  const both = YEAR_ONCE.reduce((s, [re, read]) => s.replace(re, (all, ...a) => { const at = a.findIndex(Number.isInteger); const [y, m] = read(...a.slice(0, at)) || []; return m ? take(all, a[at], y, [m]) : all; }), line);
  const rest = both.replace(FROM_TO, '–')
    .replace(SHORT_SPAN, (all, m1, y1, m2, y2, gap, m3, y3, m4, y4, at) => {
      const [first, last] = [all.slice(0, all.indexOf(gap)), all.slice(all.indexOf(gap) + gap.length)];
      take(first, at, century(y1 ?? y2), [Number(m1 ?? m2)]);
      if (last) take(last, at + all.length - last.length, century(y3 ?? y4), [Number(m3 ?? m4)]);
      return `${blank(first)}${gap}${blank(last)}`;
    })
    .replace(/(?<!\p{L})(\p{L}{3,10})\.? ?['’](\d{2})(?!\d)/gu, (all, name, yy, at) => (MONTH.has(fold(name)) ? take(all, at, century(yy), [MONTH.get(fold(name))]) : all)) // "Jul '18"
    .replace(new RegExp(`(?:(?<!\\d)\\d{1,2}(?:st|nd|rd|th|\\.)? (?:of |de )?)?(?<!\\p{L})(\\p{L}{3,10})\\.?,?[ \\u00a0](?:de )?(?:\\d{1,2}(?:st|nd|rd|th)?,? )?(${YEAR})(?!\\d)`, 'giu'), (all, name, y, at) => (MONTH.has(fold(name)) ? take(all, at, y, [MONTH.get(fold(name))]) : all))
    .replace(new RegExp(`(?<![\\d.,/-])(${YEAR})([-/.])(0?[1-9]|1[0-2])(?:\\2\\d{1,2})?(?![\\d]|[.,-]\\d)`, 'g'), (all, y, _s, m, at) => take(all, at, y, [Number(m)]))
    .replace(new RegExp(`(?<![\\d.,/-])(?:(\\d{1,2})[/.-])?(\\d{1,2})[/.-](${YEAR})(?!\\d|[.,-]\\d)`, 'g'), (all, a, b, y, at) => take(all, at, y, [Number(a ?? 0), Number(b)]))
    .replace(new RegExp(`(${YEAR})\\s?年(?:\\s?(\\d{1,2})\\s?月(?:\\s?\\d{1,2}\\s?日)?)?`, 'g'), (all, y, m, at) => take(all, at, y, m ? [Number(m)] : []))
    .replace(new RegExp(`(?<![\\d.,/])(${YEAR})(\\s?[-–—/]\\s?)(\\d{2})(?![\\d%]|[.,]\\d)`, 'g'), (all, y, _s, yy, at) => { take(y, at, y, []); return take(all, at, `${y.slice(0, 2)}${yy}`, []); })
    .replace(new RegExp(`(?<![\\d.,$€£¥/])${YEAR}(?![\\d%]|[.,]\\d|${letter})`, 'g'), (y, at) => take(y, at, y, []))
    .replace(/\d{1,2}\s?月(?:\s?\d{1,2}\s?日)?/g, blank)
    // "5 March", "March 5th"
    .replace(/(?<!\d)\d{1,2}(?:st|nd|rd|th|\.)? (?:of |de )?(\p{L}{3,10})(?!\p{L})/giu, (all, name) => (MONTH.has(fold(name)) ? blank(all) : all))
    .replace(/(?<!\p{L})(\p{L}{3,10})\.? \d{1,2}(?:st|nd|rd|th)?(?![\d%.,]|\s?[\p{L}])/giu, (all, name) => (MONTH.has(fold(name)) ? blank(all) : all));
  return { found, rest };
}

const NOW = "(?:present|current(?:ly)?|now|today|ongoing|heute|jetzt|aktuell|aujourd'hui|actuel(?:lement)?|présent|actualidad|actual|presente|atual|oggi|至今|现在|目前|今|現在)";
const LEADS_TO = '(?:[-–—~|·•]|to|bis|until|till|through|à|al?|至|到)';
const UP_TO = new RegExp(`^[\\s.)]*(?:${LEADS_TO}\\s*)+$`, 'i');
const UP_TO_NOW = new RegExp(`^[\\s.)]*(?:(?:${LEADS_TO}|,)\\s*)*(?:${NOW}(?!${letter})|(?<=[-–—]\\s*)$)`, 'iu'); // "2021 –" as well
const SINCE = /(?<![a-z])(?:since|seit|depuis|desde|dal)\s*$|自从?\s*$/i;
/**
 * The stretches of time in a line: each date with the one that ends it, 'now', or null when the line doesn't
 * say. "Mar 2021 – Jun 2025", "2021 | 2023", "seit April 2020"; "2017, 2019" are two dates.
 */
export function spans(line, { found: all, rest } = dates(line)) {
  const found = [...all].sort((a, b) => a.start - b.start);
  return found.map((from, i) => {
    const next = found[i + 1];
    const gap = rest.slice(from.start + from.raw.length, next?.start);
    if (next && (next.start === from.start || UP_TO.test(gap))) return { from, until: next, raw: line.slice(from.start, next.start + next.raw.length) };
    const now = UP_TO_NOW.exec(gap)?.[0];
    const since = SINCE.exec(rest.slice(0, from.start))?.[0];
    return { from, until: now !== undefined || since !== undefined ? 'now' : null, raw: `${since ?? ''}${from.raw}${now ?? ''}`.trim() };
  });
}
