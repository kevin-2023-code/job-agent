import { PATHS } from './paths.mjs';
import { readDates, readTable, writeTable } from './table.mjs';
export { isDate, nextId } from './table.mjs';

export const COLUMNS = ['id', 'date', 'company', 'role', 'status', 'grade', 'url', 'report', 'next', 'next_date', 'notes'];
export const STATUSES = ['evaluated', 'applied', 'screen', 'interview', 'offer', 'rejected', 'withdrawn', 'skipped', 'ghosted'];

// What the candidate typed by hand stays as they wrote it, and counts as the status it says: "Rejected
// (email)", "phone screen", "面试中". A word that says it went in decides, whatever stands beside it
// ("applied, wish me luck", "passed first round"), and one that says nothing known counts as applied: a
// role is not applied to twice because of a word.
const TYPED = [ // the status, the words that say so, and those that may describe the job as well: "saved (on-site only)"
  ['withdrawn', /withdr[ae]w|(?:not|no longer) interested after|撤/],
  ['offer', /(?<!\bno )\boffer(?:ed)?\b|\bhired\b|\baccepted\b|录用|录取/],
  ['rejected', /reject|\bdeclined\b|turned down|unsuccessful|\bno offer\b|\bnot (?:selected|moving)|拒|没过|挂了/, /no longer/],
  ['ghosted', /ghost/, /no (?:reply|response|answer|news)|没回|[无未]回复|没消息/],
  ['interview', /interview|面试|[一二三四终]面/, /on-?site|\bfinal\b|\bround\b|take-?home|\bpanel\b/],
  ['screen', /phone screen|\boa\b|笔试|初筛/, /screen|phone|\bcall\b|assessment|recruiter (?:chat|interested|repl|reached|respon)|电话/],
  ['applied', /\b(?:applied|submitted|sent)\b|已投|投[了过递]/, /follow(?:ed|ing)?[ -]?up/],
  ['evaluated', /\bto[ -]?do\b|\btbd\b/],
];
const ASIDE = [ // what the status opens with when nothing went in
  ['skipped', /skip|跳过|不感兴趣|不合适|\bnot (?:\w+ )?interested|no longer interested|^pass$|\bpass(?:ed|ing)? on (?:it|this|them)\b|\bnot applying|(?:do not|don't|won't|will not) apply/],
  ['evaluated', /^[\s–—-]*$|evaluat|\bsaved?\b|bookmark|(?<!easy )\bappl(?:y|ying)\b|收藏|考虑|感兴趣|^(?:(?:very|really|still) )*interested|^(?:wish|shortlist$|prepar|draft|consider|maybe|later|backlog|queue|watch)/],
];
// "Not applied yet" and "还没投" say the opposite of the word in them.
const plainly = (status) => status.replace(/[’‘]/g, "'").replace(/不(?:再|想|打算|准备)?投[递了过]?/g, ' skip ')
  .replace(/(?:没有?|未|待|想|准备|打算)投[递了过]?|\b(?:not|never|\w+n't|to be)(?: (?:yet|been|be))* (?:applied|submitted|sent)\b/g, ' to apply ').trim();
export function statusOf({ status }) {
  if (STATUSES.includes(status)) return status;
  const text = plainly(status);
  const [opens] = text.split(/[,;:.(（，；：。]|\s[-–—|]\s/);
  const aside = ASIDE.find(([, re]) => re.test(opens.trim()))?.[0];
  return TYPED.find(([, sure, maybe]) => sure.test(text) || (!aside && maybe?.test(text)))?.[0] ?? aside ?? 'applied';
}
// An application went in for every row past `evaluated`, unless it was skipped.
export const wasSent = (row) => !['evaluated', 'skipped'].includes(statusOf(row));

// "Applied", typed by hand, is `applied`.
export const readTracker = (file = PATHS.tracker) => readDates(readTable(file, ['id', 'company', 'role', 'status']), 'date', 'next_date').map((r) => ({ ...r, status: r.status.trim().toLowerCase() }));
export const writeTracker = (rows, file = PATHS.tracker) => writeTable(file, COLUMNS, rows);

export function findRows(rows, text) {
  const t = text.toLowerCase();
  return rows.filter((r) => r.id === text || `${r.company} ${r.role} ${r.url}`.toLowerCase().includes(t));
}

export function stats(rows) {
  const by = (k) => rows.reduce((m, r) => ((m[r[k] || '-'] = (m[r[k] || '-'] ?? 0) + 1), m), {});
  const sent = rows.filter(wasSent);
  const replied = sent.filter((r) => ['screen', 'interview', 'offer', 'rejected'].includes(statusOf(r)));
  const advanced = sent.filter((r) => ['screen', 'interview', 'offer'].includes(statusOf(r)));
  const byGrade = {};
  for (const r of sent) {
    const g = r.grade || '-';
    byGrade[g] ??= { applied: 0, advanced: 0 };
    byGrade[g].applied++;
    if (advanced.includes(r)) byGrade[g].advanced++;
  }
  return {
    total: rows.length,
    by_status: by('status'),
    applied: sent.length,
    reply_rate: sent.length ? replied.length / sent.length : 0,
    advance_rate: sent.length ? advanced.length / sent.length : 0,
    by_grade: byGrade,
  };
}
