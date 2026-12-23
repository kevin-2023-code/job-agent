#!/usr/bin/env node
// The local to-apply list (data/apply-list.tsv).
//   list [--all]                          open rows (--all: done and skipped too)
//   add --company C --role R [--url U] [--by candidate|agent] [--note text] [--force]
//                                         not added when an application for it went in already; an
//                                         agent pick not when it was skipped either (--force: below)
//   approve <id>… | approve --all         approve agent picks (or every waiting pick)
//   done <id>…                            applied: leaves the list (log it with `track` too)
//   skip <id>… --kind K [--note text]     couldn't apply; K: sign_in, not_a_fit, required_question, closed, other
//   skip --company C --role R [--url U] --kind K   the same, for a role that isn't on the list yet
//   back <id>…                            put skipped rows back on the list
//   remove <id>…

import { PATHS, parseArgs, rowIds, today, wrongOption } from './lib/paths.mjs';
import { readList, writeList, addRow, setSkip, putBack, waiting, ready, SKIP_KINDS, WAITING_MAX } from './lib/apply-list.mjs';
import { hold } from './lib/files.mjs';
import { sameLink } from './lib/same-job.mjs';
import { readTracker } from './lib/tracker.mjs';

const words = process.argv.slice(2);
const [cmd, ...rest] = !words.length || words[0].startsWith('--') ? ['list', ...words] : words; // `job-agent list --all`
const args = parseArgs(rest);
const fail = (msg) => { console.error(msg); process.exit(1); };
const OPTIONS = { list: 'all', add: 'company= role= url= by= note= force', approve: 'all', done: '', skip: 'kind= note= company= role= url=', back: '', remove: '' };
if (args.notes !== undefined && args.note === undefined) { args.note = args.notes; delete args.notes; } // the tracker's word for it
if (OPTIONS[cmd] !== undefined) {
  const wrong = wrongOption(args, OPTIONS[cmd]);
  if (wrong) fail(`${wrong} Nothing was changed.`);
}
let rows;
try {
  if (cmd !== 'list') hold(PATHS.applyList);
  rows = readList();
} catch (e) { fail(e.message); }

function show(list) {
  if (!list.length) { console.log('(none)'); return; }
  for (const r of list) {
    const tag = r.state === 'skipped' ? `skipped: ${r.kind}${r.reason ? ` (${r.reason})` : ''}`
      : r.state !== 'open' ? r.state
      : r.approved === 'yes' ? 'ready' : 'waiting for approval';
    const by = r.added_by === 'agent' ? ' [agent pick]' : '';
    console.log(`#${r.id.padEnd(4)} ${r.company} — ${r.role}${by}  · ${tag}${r.note ? `\n       ${r.note}` : ''}`);
  }
}

// All of them or none: a number that isn't there changes nothing.
const ids = rowIds(args._);
function getRows() {
  if (!ids.length) fail(`${cmd} needs a row's number. Try: job-agent list --all`);
  return ids.map((id) => rows.find((r) => r.id === id) ?? fail(`No row #${id}. Nothing was changed. Try: job-agent list --all`));
}
const text = (v) => (typeof v === 'string' ? v : '');
const given = () => ({ company: text(args.company), role: text(args.role), url: text(args.url), date: today(), applications: readTracker() });
const sent = (r) => `${r.company} — ${r.role}${r.date ? `, applied ${r.date} (tracker #${r.id}, ${r.status})` : ` (#${r.id} on this list, done)`}`;

try {
  switch (cmd) {
    case 'list': {
      const list = args.all ? rows : rows.filter((r) => !['skipped', 'done'].includes(r.state));
      show(list);
      console.log(`\n${ready(rows).length} ready · ${waiting(rows).length}/${WAITING_MAX} picks waiting for approval`);
      break;
    }
    case 'add': {
      if (args._.length) fail(`"${args._.join(' ')}" belongs to no option: put quotes around a value with spaces. Nothing was changed.`);
      const { row, added, changed, why, twin } = addRow(rows, { ...given(), by: args.by || 'candidate', note: text(args.note), force: Boolean(args.force) });
      if (added || changed) writeList(rows);
      const like = (r) => `${sameLink(r, { url: text(args.url) }) ? 'This link' : 'This title at this company'} ${r.state === 'open' ? `is on the list already: #${r.id} ${r.company} — ${r.role}` : `was applied to before: ${sent(r)}`}`;
      const said = {
        open: () => `Already on the list as #${row.id}`,
        approved: () => `Already on the list as #${row.id}, waiting for approval: approved now`,
        put_back: () => `Back on the list as #${row.id}: it was skipped before`,
        skipped: () => `Not added: skipped before as #${row.id}. \`job-agent list back ${row.id}\` if the candidate wants it after all.`,
        applied: () => `Not added: an application for this posting went in already: ${sent(row)}.${args.by === 'agent' ? '' : ' --force adds it anyway.'}`,
        twin: () => `Not added. ${like(row)}. Add it with --force once you have checked it is a different opening.`,
      };
      console.log(added ? `Added #${row.id}` : said[why]());
      if (added && twin) console.log(`${like(twin)}. Check it is a different opening before applying.`);
      if (row.state && why !== 'twin') show([row]);
      break;
    }
    case 'approve': {
      if (args.all && (args.all !== true || ids.length)) fail('approve takes numbers, or --all for every pick that waits: not both. Nothing was approved.');
      const list = args.all ? waiting(rows) : getRows();
      for (const r of list) r.approved = 'yes';
      writeList(rows);
      console.log(`Approved ${list.map((r) => `#${r.id}`).join(', ') || 'none: no pick is waiting'}`);
      break;
    }
    case 'done': {
      const list = getRows();
      for (const r of list) r.state = 'done';
      writeList(rows);
      console.log(`${list.map((r) => `#${r.id}`).join(', ')} done`);
      break;
    }
    case 'skip': {
      if (typeof args.kind !== 'string' || !(ids.length || args.company)) fail(`skip <id> --kind <${SKIP_KINDS.join('|')}> [--note text], or --company C --role R [--url U] in place of the id`);
      const { row, why } = ids.length ? {} : addRow(rows, { ...given(), by: 'agent', force: true, setAside: true });
      if (why === 'applied') fail(`Not set aside: an application for this posting went in already: ${sent(row)}.`);
      const list = row ? [row] : getRows();
      for (const r of list) setSkip(r, args.kind, text(args.note));
      writeList(rows);
      show(list);
      break;
    }
    case 'back': {
      const list = getRows();
      list.forEach(putBack);
      writeList(rows);
      show(list);
      break;
    }
    case 'remove': {
      const list = getRows();
      writeList(rows.filter((r) => !list.includes(r)));
      console.log(`Removed ${list.map((r) => `#${r.id}`).join(', ')}`);
      break;
    }
    default:
      fail(`Unknown command "${cmd}". Commands: list, add, approve, done, skip, back, remove`);
  }
} catch (e) {
  fail(e.message);
}
