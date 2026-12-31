#!/usr/bin/env node
// Is every figure, date, contact detail, degree, role, skill and name in a draft in the candidate's own records?
//   node scripts/facts.mjs <draft>… [--source <file>]… [--posting <file>] [--json]
// Records: profile/cv.md, profile/resumes/, profile/career.md, profile/profile.yml, the settled
// figures in profile/stories.md, and every --source (what get_resume answered, saved to a file as it came).
// It only reads. Exit code: 0 no claim is without a source (names may be listed for a look), 1 some are,
// 2 nothing to compare.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { EXAMPLE_CONTACTS, isExample, ownStories } from './lib/example.mjs';
import { PATHS, WORKSPACE, ws } from './lib/paths.mjs';
import { draftText } from './lib/answers.mjs';
import { outsideRun } from './lib/run-guard.mjs';
import { careerRecords, checkDraft, languageOf, profileRecords, readRecords, storyRecords } from './lib/facts.mjs';

const USAGE = `job-agent facts <draft>… [--source <file>]… [--posting <file>] [--json]

Is everything a CV, a letter or an answer states in the candidate's own records? Looks up each
figure, date, contact detail and degree, the level of a language or a certificate, the names in the
text, and in a CV the titles, employers, schools and skills. A draft is Markdown, plain text, or what
tailor_resume or write_cover_letter answered, saved to a file as it came.

Records: profile/cv.md, profile/resumes/, profile/career.md, profile/profile.yml and the settled
figures in profile/stories.md, plus every --source: what get_resume answered, saved to a file as it
came, or any other text of theirs.
--posting names the job posting's text, so what is about the employer is told apart, and a word of
the posting's that no record has is found wherever it stands.

It never edits. Exit code: 0 no claim is without a source (names may still be listed for a look),
1 some are, 2 nothing to compare.`;

const drafts = [];
const sources = [];
let posting = '';
let json = false;
let help = false;
const argv = process.argv.slice(2);
const stop = (message) => { console.error(message); process.exit(2); };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') json = true;
  else if (a === '--help') help = true;
  else if (a === '--source' || a === '--posting') {
    const file = argv[++i];
    if (!file || file.startsWith('--')) stop(`${a} needs a file`);
    if (a === '--source') sources.push(file); else posting = file;
  } else if (a.startsWith('--')) stop(`Unknown option ${a}\n\n${USAGE}`);
  else drafts.push(a);
}
if (help || !drafts.length) { console.log(USAGE); process.exit(help ? 0 : 2); }
const refused = outsideRun([...drafts, ...sources, posting]);
if (refused) stop(refused);

const isText = (file) => ['.md', '.txt', '.json', '.yml', '.yaml', ''].includes(extname(file).toLowerCase());
function read(file) {
  if (!existsSync(file) || !statSync(file).isFile()) stop(`No such file: ${file}`);
  if (!isText(file)) stop(`Not a text file: ${file} (save its text as .md or .txt first)`);
  return readFileSync(file, 'utf8');
}

const resumes = existsSync(PATHS.resumes) ? readdirSync(PATHS.resumes).filter((f) => !f.startsWith('.') && f !== 'README.md').map((f) => join(PATHS.resumes, f)) : [];
const own = [
  { file: PATHS.cv }, ...resumes.filter(isText).map((file) => ({ file })), { file: ws('profile', 'career.md'), of: careerRecords },
  { file: PATHS.profile, of: profileRecords }, { file: PATHS.stories, of: (t) => (/^## /m.test(ownStories(t)) ? storyRecords(ownStories(t)) : '') },
].filter(({ file }) => existsSync(file));
// The example person's files say nothing about the candidate; a draft is no record of itself.
const same = new Set(drafts.map((f) => resolve(f)));
const records = own.map(({ file, of = (t) => t }) => ({ file, raw: readFileSync(file, 'utf8'), of }))
  .filter(({ file, raw }) => !same.has(resolve(file)) && !isExample(raw))
  .map(({ file, raw, of }) => ({ file, text: of(raw) })).filter(({ text }) => text.trim());
for (const file of sources) records.push({ file, text: read(file) });
// Without a résumé, the profile's address and the stories are too little to judge a draft by.
const mine = records.filter(({ file }) => file !== PATHS.profile && file !== PATHS.stories);
if (!mine.length) {
  const example = existsSync(PATHS.cv) && isExample(readFileSync(PATHS.cv, 'utf8')) ? ' profile/cv.md is still the example person\'s.' : '';
  stop(`No résumé to compare with: this checks a draft against profile/cv.md, or against what get_resume answered, saved to a file (--source <file>).${example}`);
}

const name = (file) => { const r = relative(WORKSPACE, resolve(file)); return r && !r.startsWith('..') ? r : file; };
const known = readRecords(records.map((r) => r.text));
known.languages = new Set(mine.map((r) => languageOf(r.text)).filter(Boolean)); // whatever the profile is written in
for (const c of EXAMPLE_CONTACTS) { known.ids.delete(`email ${c}`); known.ids.delete(`link ${c}`); } // nobody's own
const ad = posting ? readRecords([read(posting)]) : null;
const results = drafts.map((file) => {
  const text = read(file);
  const draft = draftText(text);
  return { draft: name(file), lines: draft === text, ...checkDraft(draft, known, { posting: ad }) }; // the lines of a text made from JSON are nobody's
});
const unread = resumes.filter((f) => !isText(f)).map(name);

if (json) console.log(JSON.stringify({ sources: records.map((r) => name(r.file)), notRead: unread, results }, null, 2));
else {
  const list = (rows, r) => rows.forEach((x) => console.log(`  ${r.lines ? `line ${String(x.line).padEnd(4)} ` : ''}"${x.text}"${x.kind === 'figure' ? '' : ` (${x.kind})`}${x.posting ? ', the posting\'s own' : ''}${x.near === x.text ? '' : `   in: ${excerpt(x)}`}`));
  for (const r of results) {
    const n = Object.entries(r.counts).filter(([, c]) => c).map(([k, c]) => `${c} ${c === 1 ? k : k.replace(/y$/, 'ie')}${c === 1 ? '' : 's'}`).join(', ');
    console.log(`${r.draft}: ${n || 'no figures, dates or degrees'}`);
    if (r.missing.length) { console.log('No record has:'); list(r.missing, r); }
    if (r.posting.length) { console.log('Only the posting has (fine about the employer, never about the candidate):'); list(r.posting, r); }
    if (r.named.length) {
      console.log(`Named in the text and in no record (${r.cv ? '' : "the employer's own names are fine; about the candidate, "}keep one only as another word for work a record shows):`);
      list(r.named, r);
    }
    if (r.translated && r.named.length) console.log('This draft is in another language than the records, so a title, an employer, a school or a skill is listed for being translated: compare each with the record yourself.');
    if (!r.missing.length && !r.posting.length && !r.named.length) console.log('Everything looked up is in the records.');
    if (r.nouns) console.log('German capitalises every noun, so of the names in running text only an employer after "bei", a firm (GmbH, AG), a school and names like "PostgreSQL" or "AWS" are looked up: check the others yourself.');
    console.log('');
  }
  console.log(`Compared with ${records.map((r) => name(r.file)).join(', ')}.${unread.length ? ` Not read: ${unread.join(', ')}.` : ''}`);
  if (results.some((r) => r.missing.length)) console.log("Each one needs a source: correct it, take it out, or ask the candidate (what they confirm goes into their profile first). Don't reword it to pass.");
  console.log('This finds what no record has, not a true figure used for the wrong thing: read the draft against the résumé too.');
}
process.exitCode = results.some((r) => r.missing.length) ? 1 : 0;

// The words around it, so the line can be found in a long paragraph.
function excerpt({ near, text }) {
  const at = Math.max(0, near.indexOf(text));
  const from = Math.max(0, at - 40);
  const part = near.slice(from, at + text.length + 40);
  return `${from ? '…' : ''}${part.trim()}${from + part.length < near.length ? '…' : ''}`;
}
