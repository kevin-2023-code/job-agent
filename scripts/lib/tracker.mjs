import { PATHS } from './paths.mjs';
import { readDates, readTable, writeTable } from './table.mjs';
export { isDate, nextId } from './table.mjs';

export const COLUMNS = ['id', 'date', 'company', 'role', 'status', 'grade', 'url', 'report', 'next', 'next_date', 'notes'];
export const STATUSES = ['evaluated', 'applied', 'screen', 'interview', 'offer', 'rejected', 'withdrawn', 'skipped', 'ghosted'];

// What the candidate typed by hand stays as they wrote it, and counts as the status it says: "Rejected
// (email)", "phone screen", "面试中". One that says nothing known counts as applied: a role is not applied
// to twice because of a word this script doesn't know.
const TYPED = [
  ['skipped', /skip|not interested|\bpass(?:ed)?\b|不投|跳过/],
  ['evaluated', /^$|evaluat|\bsaved?\b|interested|wish|bookmark|shortlist|\bto[ -]?(?:do|apply)\b|\bnot (?:yet )?(?:applied|sent)|未投|待投|想投|收藏/],
  ['withdrawn', /withdr[ae]w|撤/],
  ['offer', /^offer|\bhired\b|accepted|录用/],
  ['rejected', /reject|declined|turned down|no longer|拒|没过/],
  ['ghosted', /ghost|no (?:reply|response|answer|news)|没回|无回复/],
  ['interview', /interview|on-?site|final|assessment|take-?home|面试|笔试/],
  ['screen', /screen|phone|recruiter|\bcall\b/],
];
export const statusOf = ({ status }) => (STATUSES.includes(status) ? status : TYPED.find(([, re]) => re.test(status))?.[0] ?? 'applied');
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
