#!/usr/bin/env node
// The local to-apply list (data/apply-list.tsv).
//   list [--all]                          open rows (--all: done and skipped too)
//   add --company C --role R [--url U] [--by candidate|agent] [--note text] [--force]
//                                         not added when an application for it went in already; an
//                                         agent pick not when it was skipped either (--force: below)
//   approve <id> | approve --all          approve an agent pick (or every waiting pick)
//   done <id>                             applied: leaves the list (log it with `track` too)
//   skip <id> --kind K [--note text]      couldn't apply; K: sign_in, not_a_fit, required_question, closed, other
//   back <id>                             put a skipped row back on the list
//   remove <id>

import { parseArgs, today } from './lib/paths.mjs';
import { readList, writeList, addRow, setSkip, putBack, waiting, ready, SKIP_KINDS, WAITING_MAX } from './lib/apply-list.mjs';
import { readTracker } from './lib/tracker.mjs';

const [cmd = 'list', ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
const fail = (msg) => { console.error(msg); process.exit(1); };
let rows;
try { rows = readList(); } catch (e) { fail(e.message); }

function show(list) {
  if (!list.length) { console.log('(none)'); return; }
  for (const r of list) {
    const tag = r.state === 'skipped' ? `skipped: ${r.kind}${r.reason ? ` (${r.reason})` : ''}`
      : r.state === 'done' ? 'done'
      : r.approved === 'yes' ? 'ready' : 'waiting for approval';
    const by = r.added_by === 'agent' ? ' [agent pick]' : '';
    console.log(`#${r.id.padEnd(4)} ${r.company} — ${r.role}${by}  · ${tag}${r.note ? `\n       ${r.note}` : ''}`);
  }
}

function getRow(id) {
  const row = rows.find((r) => r.id === String(id));
  if (!row) fail(`No row #${id}. Try: job-agent list --all`);
  return row;
}

try {
  switch (cmd) {
    case 'list': {
      const list = args.all ? rows : rows.filter((r) => r.state === 'open');
      show(list);
      console.log(`\n${ready(rows).length} ready · ${waiting(rows).length}/${WAITING_MAX} picks waiting for approval`);
      break;
    }
    case 'add': {
      const text = (v) => (typeof v === 'string' ? v : '');
      const { row, added, changed, why, twin } = addRow(rows, {
        company: text(args.company), role: text(args.role), url: text(args.url), by: args.by || 'candidate', note: text(args.note),
        date: today(), applications: readTracker(), force: Boolean(args.force),
      });
      if (added || changed) writeList(rows);
      const sent = (r) => `${r.company} — ${r.role}${r.date ? `, applied ${r.date} (tracker #${r.id}, ${r.status})` : ` (#${r.id} on this list, done)`}`;
      const like = (r) => (r.state === 'open' ? `The same title at this company is on the list already: #${r.id} ${r.company} — ${r.role}` : `This title at this company was applied to before: ${sent(r)}`);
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
      const list = args.all ? waiting(rows) : [getRow(args._[0])];
      for (const r of list) r.approved = 'yes';
      writeList(rows);
      console.log(`Approved ${list.length}`);
      break;
    }
    case 'done': {
      const row = getRow(args._[0]);
      row.state = 'done';
      writeList(rows);
      console.log(`#${row.id} done`);
      break;
    }
    case 'skip': {
      const row = getRow(args._[0]);
      if (typeof args.kind !== 'string') fail(`skip <id> --kind <${SKIP_KINDS.join('|')}> [--note text]`);
      setSkip(row, args.kind, typeof args.note === 'string' ? args.note : '');
      writeList(rows);
      show([row]);
      break;
    }
    case 'back': {
      const row = getRow(args._[0]);
      putBack(row);
      writeList(rows);
      show([row]);
      break;
    }
    case 'remove': {
      const row = getRow(args._[0]);
      rows.splice(rows.indexOf(row), 1);
      writeList(rows);
      console.log(`Removed #${row.id}`);
      break;
    }
    default:
      fail(`Unknown command "${cmd}". Commands: list, add, approve, done, skip, back, remove`);
  }
} catch (e) {
  fail(e.message);
}
