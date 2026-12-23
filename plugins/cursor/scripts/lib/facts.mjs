// Is everything a draft states in the candidate's own records? Figures, dates, contact details and,
// in a CV, the role lines, the skills and the names in the text are looked up in their files. A
// plain comparison: it finds what no record has, not whether a figure is used for the right thing.

import { fold, spaced } from './match.mjs';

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
const GROWTH = [[/\b(?:doubl(?:ed|ing|e)|verdoppel(?:t|te|n)|twice)\b/i, 'times 2'], [/\b(?:tripl(?:ed|ing|e)|verdreifach(?:t|te|en))\b/i, 'times 3'], [/\b(?:quadrupl(?:ed|ing|e)|vervierfach(?:t|te|en))\b/i, 'times 4'],
  [/\b(?:tenfold|zehnfach)/i, 'times 10'], [/\b(?:halv(?:ed|ing)|half|halbier(?:t|te|en))\b/i, 'percent 50'], [/\bzero|\bnull\b|零/i, 'plain 0']];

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

// --- names: roles, employers, skills -------------------------------------------------------------

const ALIASES = [
  'postgres|postgresql', 'k8s|kubernetes', 'js|javascript', 'ts|typescript', 'go|golang', 'c#|csharp', '.net|dotnet', 'mongo|mongodb', 'aws|amazon web services', 'gcp|google cloud|google cloud platform', 'azure|microsoft azure',
  'react|react.js|reactjs', 'node|node.js|nodejs', 'vue|vue.js|vuejs', 'next.js|nextjs', 'express|express.js|expressjs', 'angular|angularjs', 'sklearn|scikit-learn', 'pytorch|torch', 'elasticsearch|elastic',
  'ml|machine learning', 'ai|artificial intelligence', 'nlp|natural language processing', 'llm|large language model', 'ci/cd|continuous integration', 'etl|extract transform load', 'api|application programming interface',
  'bs|bsc|bachelor of science|bachelors', 'ba|bachelor of arts|bachelors', 'ms|msc|master of science|masters', 'ma|master of arts|masters', 'phd|doctor of philosophy|doctorate',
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

const SKILLS = /skill|technolog|tech stack|stack|tools|kenntnisse|fahigkeiten|competence|competencia|competenze|habilidades|aptitudes|vaardigheden|技能|技术|技術|スキル|기술/;
const parts = (s) => s.split(/\s+[—–|·•@-]\s+|\s*[|·•;]\s*|,\s+|\s+at\s+|\s*[()]\s*/).map((p) => p.trim()).filter((p) => /\p{L}/u.test(p));

function* claims(lines) {
  let section = '';
  for (const [i, raw] of lines.entries()) {
    const head = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
    if (head && head[1].length <= 2) { section = fold(head[2]); continue; }
    const text = strip(raw).trim();
    if (!text) continue;
    if (SKILLS.test(section)) {
      if (head) continue;
      const list = text.replace(/^[-*+•]\s+/, '').replace(/^[^,:]{1,40}:\s*/, '');
      for (const item of list.split(/\s*[,·•|;、，]\s*|\s+[–—]\s+|\s*[()]\s*/)) if (/\p{L}/u.test(item)) yield { line: i, text: item.trim(), kind: 'skill' };
    } else if (head) {
      for (const p of parts(strip(head[2]))) yield { line: i, text: p, kind: 'role' };
    } else if (/^\s*\*\*[^*]+[^*:]\*\*(?!:)/.test(raw) && text.length <= 120) {
      for (const p of parts(text)) yield { line: i, text: p, kind: 'role' };
    } else if (section) {
      yield { line: i, text, kind: 'prose' };
    }
  }
}

// Words in running text that look like a name: a capital inside a sentence, or a shape no plain
// word has ("PostgreSQL", "AWS", "Node.js"). German capitalises every noun, so where most words
// that could be lower case are not, only the second sort counts.
const NAME = /(?<![\p{L}\p{N}.+#/-])(?:\p{Lu}[\p{L}\p{N}]*|\p{Ll}+\p{Lu}[\p{L}\p{N}]*|\.NET)(?:[.+#&/-]?[\p{L}\p{N}]+)*(?:\+\+|#)?/gu;
const SHAPED = /\p{Lu}.*\p{Lu}|\p{Ll}\p{Lu}|[\p{L}][.+#]|\d/u;
const ORDINARY = new Set(['i', "i'm", "i've", 'present', 'english', ...MONTH.keys(), 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'apache', 'amazon', 'google', 'microsoft']);
function names(texts) {
  const words = texts.flatMap((t) => [...t.text.matchAll(NAME)].map((m) => {
    const before = t.text.slice(0, m.index).trimEnd();
    return { line: t.line, text: m[0], opens: !before || /[.!?:;•–—(-]$/.test(before) || /^[-*+•]$/.test(before) };
  }));
  const middle = texts.reduce((n, t) => n + (t.text.match(/(?<=\p{L}[,]? )\p{L}{4,}/gu)?.length ?? 0), 0);
  const nouns = words.filter((w) => !w.opens && !SHAPED.test(w.text)).length > middle * 0.25;
  return words.filter((w) => !ORDINARY.has(fold(w.text)) && (SHAPED.test(w.text) || (!w.opens && !nouns)));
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
  const r = { ids: new Set(), text: '' };
  for (const text of texts) {
    r.text += `\n${tidy(text)}`;
    for (const line of linesOf(text)) {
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

/**
 * What the draft states that no record has. `missing` needs a source; `posting` is in the job
 * posting and in no record (fine about the employer, never about the candidate); `named` are names
 * in a CV's text that no record has, which may be another word for something a record does have.
 */
export function checkDraft(text, records, { posting = null, now = new Date() } = {}) {
  const lines = linesOf(text);
  const cv = /^##\s/m.test(text);
  const near = (i) => strip(lines[i]).trim();
  const out = { cv, counts: { figure: 0, date: 0, contact: 0, role: 0, skill: 0 }, missing: [], posting: [], named: [] };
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
  });
  if (!cv) return out;

  const prose = [];
  for (const c of claims(lines)) {
    if (c.kind === 'prose') { prose.push(c); continue; }
    const name = c.text.replace(new RegExp(`(?:\\p{L}{3,10}\\.? )?${YEAR}.*$`, 'u'), '').trim();
    if (!/\p{L}/u.test(name) || EMAIL.test(name) || /^(?:present|heute|current|today|now|remote)$/i.test(name)) { EMAIL.lastIndex = 0; continue; }
    out.counts[c.kind]++;
    const whole = inText(records.text, name);
    // "Go and Python" is two skills.
    const rest = whole || c.kind !== 'skill' ? [name] : name.split(/\s+(?:and|und|et|y|e|en|&)\s+|\s*\/\s*/i);
    for (const item of rest) if (!inText(records.text, item)) report(c.line, item, c.kind, posting && inText(posting.text, item));
  }
  const seen = new Set();
  for (const w of names(prose)) {
    const key = tidy(w.text);
    if (seen.has(key) || inText(records.text, w.text)) continue;
    seen.add(key);
    out.named.push({ line: w.line + 1, text: w.text, kind: 'name', near: near(w.line), ...(posting && inText(posting.text, w.text) ? { posting: true } : {}) });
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
