// The local to-apply list (data/apply-list.tsv): roles the candidate wants applied to, and
// the agent's picks waiting for their approval. Used in local mode, and connected when the
// server has no to-apply list yet.
import { PATHS } from './paths.mjs';
import { findJob } from './same-job.mjs';
import { nextId, readTable, writeTable } from './table.mjs';
import { wasSent } from './tracker.mjs';

export const LIST_COLUMNS = ['id', 'added', 'company', 'role', 'url', 'added_by', 'note', 'approved', 'state', 'kind', 'reason'];
export const SKIP_KINDS = ['sign_in', 'not_a_fit', 'required_question', 'closed', 'other'];
export const WAITING_MAX = 40;

export const readList = (file = PATHS.applyList) => readTable(file, ['id', 'company', 'role', 'added_by', 'approved', 'state'])
  .map((r) => ({ ...r, approved: r.approved.trim().toLowerCase(), state: r.state.trim().toLowerCase() || 'open' })); // a row typed by hand may say nothing
export const writeList = (rows, file = PATHS.applyList) => writeTable(file, LIST_COLUMNS, rows);

// Picks the candidate hasn't approved yet.
export const waiting = (rows) => rows.filter((r) => r.state === 'open' && r.approved !== 'yes');

// Rows the agent may apply to now: open and approved (the candidate's own adds are approved).
export const ready = (rows) => rows.filter((r) => r.state === 'open' && r.approved === 'yes');

/**
 * Add a role, unless it is there already or an application for it went in (`applications` is the
 * tracker). Returns the row it added or found, and `why` when it added none:
 *   open      on the list already        approved  it was waiting, and the candidate's own add says yes
 *   applied   an application went in     put_back  the candidate wants a skipped role after all
 *   skipped   tried before, so the agent doesn't pick it again
 *   twin      the same title at the same company, or the same link, was applied to or is on the list, and it
 *             may be another opening: the agent looks first
 * `force`: the candidate applies again, or it has been checked that this is a different opening. It
 * never puts one posting on the list twice. `twin` on an added row is the row it may be the same as.
 * `setAside`: the row is added to be skipped at once, so it doesn't wait for anyone.
 */
export function addRow(rows, { company, role, url = '', by = 'candidate', note = '', date, applications = [], force = false, setAside = false }) {
  if (!company || !role) throw new Error('add needs --company and --role');
  if (!['candidate', 'agent'].includes(by)) throw new Error('--by is candidate or agent');
  const job = { company, role, url };
  const mine = by === 'candidate';
  const sent = [...applications.filter(wasSent), ...rows.filter((r) => r.state === 'done')];
  const open = rows.filter((r) => r.state === 'open');
  const surely = force ? ['same'] : ['same', 'likely'];

  const applied = findJob(sent, job, ...(mine ? surely : ['same']));
  if (applied && !(force && mine)) return { row: applied, added: false, why: 'applied' };
  const listed = findJob(open, job, ...surely);
  if (listed) {
    if (!mine) return { row: listed, added: false, why: 'open' };
    const why = listed.approved === 'yes' ? 'open' : 'approved';
    const changed = why === 'approved' || (!listed.url && url !== '');
    Object.assign(listed, { approved: 'yes', url: listed.url || url });
    return { row: listed, added: false, changed, why };
  }
  const skipped = findJob(rows.filter((r) => r.state === 'skipped'), job, ...surely);
  if (skipped && !mine) return { row: skipped, added: false, why: 'skipped' };
  if (skipped) {
    putBack(skipped);
    Object.assign(skipped, { approved: 'yes', url: skipped.url || url });
    return { row: skipped, added: false, changed: true, why: 'put_back' };
  }
  const twin = findJob(sent, job, 'likely', 'maybe') ?? findJob(open, job, 'likely', 'maybe') ?? null;
  if (twin && !mine && !force) return { row: twin, added: false, why: 'twin' };
  if (!mine && !setAside && waiting(rows).length >= WAITING_MAX) throw new Error(`${WAITING_MAX} picks are already waiting for approval`);
  const row = { id: nextId(rows), added: date, company, role, url, added_by: by, note, approved: mine ? 'yes' : 'no', state: 'open', kind: '', reason: '' };
  rows.push(row);
  return { row, added: true, twin };
}

export function setSkip(row, kind, reason = '') {
  if (!SKIP_KINDS.includes(kind)) throw new Error(`--kind is one of: ${SKIP_KINDS.join(', ')}`);
  Object.assign(row, { state: 'skipped', kind, reason });
}

export function putBack(row) {
  Object.assign(row, { state: 'open', kind: '', reason: '' });
}
