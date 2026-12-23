// The local to-apply list (data/apply-list.tsv): roles the candidate wants applied to, and
// the agent's picks waiting for their approval. Used in local mode, and connected when the
// server has no to-apply list yet.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PATHS } from './paths.mjs';
import { sameJob, sameLink, sameRole } from './same-job.mjs';
import { wasSent } from './tracker.mjs';

export const LIST_COLUMNS = ['id', 'added', 'company', 'role', 'url', 'added_by', 'note', 'approved', 'state', 'kind', 'reason'];
export const SKIP_KINDS = ['sign_in', 'not_a_fit', 'required_question', 'closed', 'other'];
export const WAITING_MAX = 40;

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();

export function readList(file = PATHS.applyList) {
  if (!existsSync(file)) return [];
  const [header, ...lines] = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  if (!header) return [];
  const cols = header.split('\t');
  return lines.map((l) => {
    const cells = l.split('\t');
    return Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']));
  });
}

export function writeList(rows, file = PATHS.applyList) {
  mkdirSync(dirname(file), { recursive: true });
  const body = rows.map((r) => LIST_COLUMNS.map((c) => clean(r[c])).join('\t'));
  writeFileSync(file, [LIST_COLUMNS.join('\t'), ...body].join('\n') + '\n');
}

const nextId = (rows) => String(rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1);

// Picks the agent added that the candidate hasn't approved yet.
export const waiting = (rows) => rows.filter((r) => r.state === 'open' && r.added_by === 'agent' && r.approved !== 'yes');

// Rows the agent may apply to now: open and approved (the candidate's own adds are approved).
export const ready = (rows) => rows.filter((r) => r.state === 'open' && r.approved === 'yes');

/**
 * Add a role, unless it is there already or an application for it went in (`applications` is the
 * tracker). Returns the row it added or found, and `why` when it added none:
 *   open      on the list already        approved  it was waiting, and the candidate's own add says yes
 *   applied   an application went in     put_back  the candidate wants a skipped role after all
 *   skipped   tried before, so the agent doesn't pick it again
 *   twin      same company and title as one applied to, under another link: the agent looks first
 * `force`: the candidate applies to the same posting again, or the agent has checked that a twin
 * is a different opening. `twin` on an added row is that earlier application.
 */
export function addRow(rows, { company, role, url = '', by = 'candidate', note = '', date, applications = [], force = false }) {
  if (!company || !role) throw new Error('add needs --company and --role');
  if (!['candidate', 'agent'].includes(by)) throw new Error('--by is candidate or agent');
  const job = { company, role, url };
  const mine = by === 'candidate';
  const open = rows.find((r) => r.state === 'open' && (sameLink(r.url, url) || sameRole(r, job)));
  if (open) {
    if (!mine || open.approved === 'yes') return { row: open, added: false, why: 'open' };
    open.approved = 'yes';
    return { row: open, added: false, changed: true, why: 'approved' };
  }
  const sent = [...applications.filter(wasSent), ...rows.filter((r) => r.state === 'done')];
  const applied = sent.find((r) => sameJob(r, job));
  if (applied && !(force && mine)) return { row: applied, added: false, why: 'applied' };
  const skipped = rows.find((r) => r.state === 'skipped' && sameJob(r, job));
  if (skipped && !mine) return { row: skipped, added: false, why: 'skipped' };
  if (skipped) {
    putBack(skipped);
    skipped.approved = 'yes';
    return { row: skipped, added: false, changed: true, why: 'put_back' };
  }
  const twin = sent.find((r) => sameRole(r, job)) ?? null;
  if (twin && !mine && !force) return { row: twin, added: false, why: 'twin' };
  if (!mine && waiting(rows).length >= WAITING_MAX) throw new Error(`${WAITING_MAX} picks are already waiting for approval`);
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
