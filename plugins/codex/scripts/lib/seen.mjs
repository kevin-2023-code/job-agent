// data/seen.json: the postings `job-agent scan` has shown, so a later scan lists only new
// ones and `job-agent check` can count earlier sightings and spot a repost even when
// data/pipeline.md was edited or cleared. Each entry is {id, company, title, url, date},
// the date being the day it was first shown. A file from an older version holds bare ids:
// they stay readable and are kept as they are.

import { existsSync, readFileSync } from 'node:fs';

export function readSeen(path) {
  if (!existsSync(path)) return [];
  let list;
  try {
    list = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    // Never start over silently: a scan would then show every posting again as new.
    throw new Error(`${path} is not valid JSON. Fix it, or delete it to start the scan history over.`);
  }
  if (!Array.isArray(list)) throw new Error(`${path} should hold a list. Fix it, or delete it to start the scan history over.`);
  return list;
}

export const seenId = (entry) => (typeof entry === 'string' ? entry : typeof entry?.id === 'string' ? entry.id : '');

// The list with each posting not in it yet added once, in the order given.
export function rememberSeen(list, jobs, date) {
  const ids = new Set(list.map(seenId).filter(Boolean));
  const out = [...list];
  for (const j of jobs) {
    if (!j?.id || ids.has(j.id)) continue;
    ids.add(j.id);
    out.push({ id: j.id, company: j.company ?? '', title: j.title ?? '', url: j.url ?? '', date });
  }
  return out;
}

// One entry a line, so the file stays readable and diffs stay small.
export const formatSeen = (list) => (list.length ? `[\n${list.map((e) => JSON.stringify(e)).join(',\n')}\n]\n` : '[]\n');
