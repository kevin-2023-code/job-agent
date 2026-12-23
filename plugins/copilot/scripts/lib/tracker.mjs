import { PATHS } from './paths.mjs';
import { readTable, writeTable } from './table.mjs';
export { nextId } from './table.mjs';

export const COLUMNS = ['id', 'date', 'company', 'role', 'status', 'grade', 'url', 'report', 'next', 'next_date', 'notes'];
export const STATUSES = ['evaluated', 'applied', 'screen', 'interview', 'offer', 'rejected', 'withdrawn', 'skipped', 'ghosted'];
// An application went in for every row past `evaluated`, unless it was skipped.
export const wasSent = (row) => STATUSES.includes(row.status) && !['evaluated', 'skipped'].includes(row.status);

// "Applied", typed by hand, is `applied`.
export const readTracker = (file = PATHS.tracker) => readTable(file, ['id', 'company', 'role', 'status']).map((r) => ({ ...r, status: r.status.trim().toLowerCase() }));
export const writeTracker = (rows, file = PATHS.tracker) => writeTable(file, COLUMNS, rows);

export function findRows(rows, text) {
  const t = text.toLowerCase();
  return rows.filter((r) => r.id === text || `${r.company} ${r.role} ${r.url}`.toLowerCase().includes(t));
}

export function stats(rows) {
  const by = (k) => rows.reduce((m, r) => ((m[r[k] || '-'] = (m[r[k] || '-'] ?? 0) + 1), m), {});
  const sent = rows.filter(wasSent);
  const replied = sent.filter((r) => ['screen', 'interview', 'offer', 'rejected'].includes(r.status));
  const advanced = sent.filter((r) => ['screen', 'interview', 'offer'].includes(r.status));
  const byGrade = {};
  for (const r of sent) {
    const g = r.grade || '-';
    byGrade[g] ??= { applied: 0, advanced: 0 };
    byGrade[g].applied++;
    if (['screen', 'interview', 'offer'].includes(r.status)) byGrade[g].advanced++;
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
