// What the TrueInterview server serves of these skills. Its playbooks (`get_playbook`) are
// AGENTS.md and the skills with every local-only part cut out: a `## Local` section, what
// sits between <!--local--> and <!--/local--> or <!--install--> and <!--/install-->, a
// table's "Local" column and a "Local:" line. A connected agent may have no files and no
// shell, so a line left that only a local install can act on (a `job-agent` command, a
// workspace path) fails the server's sync. This test makes the same cut over every skill
// and reference the server serves or will serve, so a missing marker fails here first.
// It mirrors the server's playbook generator (`connectedOnly` and `LOCAL_ONLY`): keep the
// two in step.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MARKERS = ['local', 'install'];
// AGENTS.md sections about a local install; the server drops them, and writes its own opening.
const OVERVIEW_DROPPED = ['The workspace', 'Running the scripts', 'Skills'];
// Not served: `job-agent` is AGENTS.md's generated copy, and a run's procedure comes from the
// server itself (`get_shortlist`'s `how_to_work`).
const NOT_SERVED = new Set(['job-agent', 'job-run']);

// What only a local install can act on.
const LOCAL_ONLY = /<!--|\bConnected:|\(connected\b|`job-agent [a-z]|\bjob-agent (scan|check|discover|track|list|schedule|pdf|kb|init|changed|where|doctor|download|facts|agent|install)\b|portals\.yml|`profile\/|`knowledge\/|`data\/|`output\/|`reports\/|docs\/scoring\.md|\blocal mode\b|\b[Ll]ocally\b|\bLocal:/;

function read(rel) {
  const text = readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
  return text.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
}

function splitSections(text) {
  const out = [];
  let current = { heading: null, body: '' };
  for (const line of text.split('\n')) {
    const m = /^## (.+)$/.exec(line);
    if (m) {
      out.push(current);
      current = { heading: m[1].trim(), body: '' };
    } else {
      current.body += `${line}\n`;
    }
  }
  out.push(current);
  return out.filter((s) => s.heading || s.body.trim());
}

const joinSections = (sections) =>
  sections.map((s) => (s.heading ? `## ${s.heading}\n\n${s.body.trim()}` : s.body.trim())).join('\n\n');

const unlabel = (_whole, first) => (first ? first.toUpperCase() : '');

// One file as a connected agent gets it.
function connectedOnly(source, rel) {
  for (const name of MARKERS) {
    const opens = source.match(new RegExp(`<!--${name}-->`, 'g'))?.length ?? 0;
    const closes = source.match(new RegExp(`<!--/${name}-->`, 'g'))?.length ?? 0;
    if (opens !== closes) throw new Error(`${rel}: ${opens} <!--${name}--> and ${closes} <!--/${name}-->`);
  }
  let text = source;
  for (const name of MARKERS) {
    text = text
      .replace(new RegExp(`^[ \\t]*<!--${name}-->[ \\t]*\\n(?:(?!<!--${name}-->)[\\s\\S])*?\\n[ \\t]*<!--/${name}-->[ \\t]*\\n`, 'gm'), '')
      .replace(new RegExp(`^[ \\t]*<!--${name}-->(?:(?!<!--)[^\\n])*<!--/${name}-->[ \\t]*\\n`, 'gm'), '')
      .replace(new RegExp(` ?<!--${name}-->[\\s\\S]*?<!--/${name}-->`, 'g'), '');
  }
  text = text.replace(/^The detail for each part of this is in `references\/`[^\n]*\n/m, '');
  let sections = splitSections(text);
  if (rel === 'AGENTS.md') sections = sections.filter((s) => s.heading && !OVERVIEW_DROPPED.includes(s.heading));
  sections = sections.filter((s) => s.heading !== 'Local');
  let fenced = false;
  let localColumn = -1;
  return joinSections(sections)
    .split('\n')
    .filter((line) => !/^> Connected vs local mode/.test(line))
    .map((line) => {
      if (/^\s*```/.test(line)) fenced = !fenced;
      if (fenced || !/^\|/.test(line)) {
        localColumn = -1;
        return line;
      }
      const cells = line.split('|');
      const headed = cells.findIndex((cell) => cell.trim() === 'Local');
      if (headed > 0) localColumn = headed;
      if (localColumn < 0 || localColumn >= cells.length) return line;
      cells.splice(localColumn, 1);
      return cells.join('|');
    })
    .filter((line) => !/^\s*(?:[-*]|\d+\.)?\s*\*{0,2}Local\b[:*]/.test(line))
    .map((line) =>
      line
        .replace(/\s*\(connected\)/g, '')
        .replace(/\(connected: /g, '(')
        .replace(/^(\s*[-*] )\*\*Connected:?\*\*:?\s*$/, '$1From TrueInterview:')
        .replace(/^\| Need \| Connected \|$/, '| Need | Tool |')
        .replace(/\*\*Connected:?\*\*:?\s*([a-z])?/g, unlabel)
        .replace(/(^|[.;:] |→ |\*\* |^\s*[-*] |^\s*\d+\. )Connected(?: mode)?[:,]\s*([a-z])?/g, (_whole, lead, first) => lead + (first ? first.toUpperCase() : '')),
    )
    .join('\n');
}

function servedFiles() {
  const files = ['AGENTS.md'];
  for (const skill of readdirSync(join(ROOT, 'skills')).sort()) {
    if (NOT_SERVED.has(skill)) continue;
    files.push(`skills/${skill}/SKILL.md`);
    const refs = join(ROOT, 'skills', skill, 'references');
    if (existsSync(refs)) for (const f of readdirSync(refs).filter((f) => f.endsWith('.md')).sort()) files.push(`skills/${skill}/references/${f}`);
  }
  return files;
}

test('every served skill and reference reads whole without its local-only parts', () => {
  const files = servedFiles();
  assert.ok(files.length > 30, `found only ${files.length} files`);
  const left = [];
  for (const rel of files) {
    for (const line of connectedOnly(read(rel), rel).split('\n')) if (LOCAL_ONLY.test(line)) left.push(`${rel}: ${line.slice(0, 160)}`);
  }
  assert.deepEqual(left, [], `Mark these <!--local-->…<!--/local--> so the connected half stands alone:\n${left.join('\n')}`);
});

test('the cut: blocks, clauses, Local sections, columns and labels', () => {
  const source = [
    '## Steps',
    '',
    '1. Read it with `get_job`<!--local-->, or `job-agent check <url>` locally<!--/local-->.',
    '<!--local-->',
    '- `job-agent scan` finds roles in `portals.yml`.',
    '<!--/local-->',
    '- **Connected:** call `search_jobs`.',
    '',
    '| Need | Connected | Local |',
    '| --- | --- | --- |',
    '| Roles | `search_jobs` | `job-agent scan` |',
    '',
    '## Local',
    '',
    'Everything in `profile/`.',
  ].join('\n');
  const out = connectedOnly(source, 'x.md');
  assert.match(out, /1\. Read it with `get_job`\./);
  assert.match(out, /- Call `search_jobs`\./);
  assert.match(out, /\| Need \| Tool \|/);
  assert.doesNotMatch(out, /job-agent|portals\.yml|profile\/|## Local/);
  assert.throws(() => connectedOnly('a <!--local-->b', 'y.md'), /1 <!--local--> and 0 <!--\/local-->/);
});
