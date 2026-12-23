#!/usr/bin/env node
// The application tracker (data/applications.tsv).
//   list [--status s] [--company c]
//   find <text>
//   add --company C --role R [--url U] [--status s] [--grade G] [--report path] [--next text] [--next-date d] [--notes text]
//   set <id>… [--status s] [--grade G] [--url U] [--report path] [--next text] [--next-date d] [--date d] [--notes text]
//   note <id> <text>
//   due
//   stats [--json]

import { PATHS, parseArgs, parseDate, rowIds, today, wrongOption } from './lib/paths.mjs';
import { hold } from './lib/files.mjs';
import { readTracker, writeTracker, nextId, findRows, isDate, stats, statusOf, STATUSES } from './lib/tracker.mjs';
import { findJob } from './lib/same-job.mjs';

const words = process.argv.slice(2);
const [cmd, ...rest] = !words.length || words[0].startsWith('--') ? ['list', ...words] : words; // `track --status applied`
const args = parseArgs(rest);
const fail = (msg) => { console.error(msg); process.exit(1); };
const OF_A_ROW = 'status= grade= url= report= next next-date date= notes=';
const OPTIONS = { list: 'status= company=', find: '', add: `company= role= ${OF_A_ROW} force`, set: OF_A_ROW, note: '', due: '', stats: 'json' };
if (args.note !== undefined && args.notes === undefined) { args.notes = args.note; delete args.note; } // the to-apply list's word for it
if (OPTIONS[cmd] !== undefined) {
  const wrong = wrongOption(args, OPTIONS[cmd]);
  if (wrong) fail(`${wrong} Nothing was changed.`);
}
let rows;
try {
  if (['add', 'set', 'note'].includes(cmd)) hold(PATHS.tracker);
  rows = readTracker();
} catch (e) { fail(e.message); }

function checkStatus(s) {
  if (s && !STATUSES.includes(s)) fail(`Unknown status "${s}". One of: ${STATUSES.join(', ')}`);
}
function dateOf(s) {
  try { return s === true ? '' : parseDate(s); } catch (e) { return fail(e.message); }
}

function show(list) {
  if (!list.length) { console.log('(none)'); return; }
  for (const r of list) {
    const next = r.next ? `  → ${r.next}${r.next_date ? ` (${r.next_date})` : ''}` : '';
    console.log(`#${r.id.padEnd(4)} ${r.date}  ${r.status.padEnd(10)} ${(r.grade || '-').padEnd(2)} ${r.company} — ${r.role}${next}`);
  }
}

const save = () => { try { writeTracker(rows); } catch (e) { fail(e.message); } };
// All of them or none: a number that isn't there changes nothing.
function getRows(ids) {
  if (!ids.length) fail(`${cmd} needs a row's number. Try: job-agent track find <text>`);
  return ids.map((id) => rows.find((r) => r.id === id) ?? fail(`No row #${id}. Nothing was changed. Try: job-agent track find <text>`));
}

function apply(row) {
  if (args.status) { checkStatus(args.status); row.status = args.status; }
  if (args.grade) row.grade = String(args.grade).toUpperCase();
  if (args.url) row.url = args.url;
  if (args.report) row.report = args.report;
  if (args.next !== undefined) row.next = args.next === true ? '' : args.next;
  if (args['next-date'] !== undefined) row.next_date = dateOf(args['next-date']);
  if (args.date) row.date = dateOf(args.date);
  if (args.notes) row.notes = row.notes ? `${row.notes} | ${args.notes}` : args.notes;
}

switch (cmd) {
  case 'list': {
    let list = rows;
    if (args.status) list = list.filter((r) => statusOf(r) === args.status || r.status === args.status);
    if (args.company) list = list.filter((r) => r.company.toLowerCase().includes(String(args.company).toLowerCase()));
    show(list);
    break;
  }
  case 'find': {
    const text = args._.join(' ');
    if (!text) fail('find <text>');
    show(findRows(rows, text));
    break;
  }
  case 'add': {
    if (args._.length) fail(`"${args._.join(' ')}" belongs to no option: put quotes around a value with spaces. Nothing was changed.`);
    if (!args.company || !args.role) fail('add needs --company and --role');
    const job = { company: String(args.company), role: String(args.role), url: typeof args.url === 'string' ? args.url : '' };
    const dup = findJob(rows, job, 'same', 'likely');
    const twin = dup ? null : findJob(rows, job, 'maybe');
    if ((dup || twin) && !args.force) {
      const { id, status, company, role } = dup ?? twin;
      console.error(dup
        ? `Already tracked as #${id} (${status}): ${company} — ${role}. Use \`set ${id}\` to update, or --force to add anyway.`
        : `Maybe tracked already as #${id} (${status}): ${company} — ${role}. The same opening: \`set ${id}\` updates it. Another one: add it with --force.`);
      process.exit(2);
    }
    const row = { id: nextId(rows), date: today(), company: args.company, role: args.role, status: 'evaluated' };
    apply(row);
    rows.push(row);
    save();
    console.log(`Added #${row.id}`);
    show([row]);
    break;
  }
  case 'set': {
    const list = getRows(rowIds(args._));
    if (Object.keys(args).length === 1) fail(`What should change? Options: ${OF_A_ROW.replace(/=/g, '').split(' ').map((o) => `--${o}`).join(', ')}.`);
    list.forEach(apply);
    save();
    show(list);
    break;
  }
  case 'note': {
    const [row] = getRows(rowIds(args._.slice(0, 1)));
    const text = args._.slice(1).join(' ');
    if (!text) fail('note <id> <text>');
    row.notes = row.notes ? `${row.notes} | ${today()}: ${text}` : `${today()}: ${text}`;
    save();
    console.log(`Noted on #${row.id}`);
    break;
  }
  case 'due': {
    const t = today();
    const closed = ['rejected', 'withdrawn', 'skipped', 'offer'];
    const due = rows.filter((r) => r.next_date && (!isDate(r.next_date) || r.next_date <= t) && !closed.includes(statusOf(r)));
    show(due.sort((a, b) => a.next_date.localeCompare(b.next_date)));
    const unclear = due.find((r) => !isDate(r.next_date));
    if (unclear) console.log(`"${unclear.next_date}" can be read two ways, or not at all: \`job-agent track set ${unclear.id} --next-date <yyyy-mm-dd>\``);
    break;
  }
  case 'stats': {
    const s = stats(rows);
    if (args.json) { console.log(JSON.stringify(s, null, 2)); break; }
    const pct = (x) => `${Math.round(x * 100)}%`;
    console.log(`Tracked: ${s.total}   Applied: ${s.applied}   Reply rate: ${pct(s.reply_rate)}   Reached screen+: ${pct(s.advance_rate)}`);
    console.log('By status: ' + Object.entries(s.by_status).map(([k, v]) => `${k} ${v}`).join(', '));
    const g = Object.entries(s.by_grade).sort();
    if (g.length) console.log('By grade (applied → screen+): ' + g.map(([k, v]) => `${k} ${v.applied}→${v.advanced}`).join(', '));
    if (s.applied < 15) console.log('(Fewer than 15 applications: too few to read patterns from.)');
    break;
  }
  default:
    fail(`Unknown command "${cmd}". Commands: list, find, add, set, note, due, stats`);
}
