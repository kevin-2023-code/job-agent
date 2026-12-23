// What a TrueInterview tool answered, saved to a file, as text to read and compare. The answer is JSON, and
// it may come with a sentence before it and its next steps after it, inside a code block, or as a list of texts.

import { inHan } from './figures.mjs';

const parsed = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
// Where the list or object that opens at `from` closes; 0 when it doesn't.
function closes(text, from) {
  for (let i = from, depth = 0, quoted = false; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '\\') i++; else quoted = c !== '"'; continue; }
    if (c === '"') quoted = true;
    else if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && --depth === 0) return i + 1;
  }
  return 0;
}

const TRIES = 40; // a Markdown line may open with "[" too
/** The value in a text: all of it, most of it, or the one that holds a résumé or a letter. */
function valueIn(text) {
  if (/^\s*[[{]/.test(text)) { const whole = parsed(text); if (whole !== undefined) return whole; }
  for (const m of [...text.matchAll(/^[ \t]*(?=[[{])/gm)].slice(0, TRIES)) {
    const from = m.index + m[0].length;
    const to = closes(text, from);
    const value = to ? parsed(text.slice(from, to)) : undefined;
    if (value && (to - from > text.length / 2 || resumeIn(value) || partOf(value, 'letter', 'string') || Array.isArray(value.experience))) return value;
  }
  return undefined;
}

// The résumé in an answer that has more in it: the job a title was read from backs no title of theirs.
const resumeIn = (v) => partOf(v, 'resume', 'object');
function partOf(v, key, type) {
  if (typeof v === 'string') return partOf(valueIn(v), key, type);
  if (!v || typeof v !== 'object') return undefined;
  if (v[key] && typeof v[key] === type) return v[key];
  for (const x of Object.values(v)) { const found = partOf(x, key, type); if (found) return found; }
  return undefined;
}

/**
 * A record as text. `get_resume` answers in JSON, all on one line: here a paragraph for each thing it lists, its
 * texts side by side ("Rice University | M.S. | Statistics | 2021"), so that a degree has its own subject.
 */
export function recordText(text) {
  const whole = valueIn(text);
  if (whole === undefined) return text;
  const out = [];
  const isText = (v) => typeof v === 'string';
  const walk = (v) => {
    if (isText(v)) out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      const values = Object.values(v);
      if (values.some(isText)) out.push(values.filter(isText).join(' | '));
      values.filter((x) => !isText(x)).forEach(walk);
    }
  };
  walk(resumeIn(whole) ?? whole);
  return out.join('\n\n');
}

/** A draft as text. What tailor_resume or write_cover_letter answered is JSON: here its résumé as a CV, or its letter. */
export function draftText(text) {
  const answer = valueIn(text);
  if (answer === undefined) return text;
  const r = resumeIn(answer) ?? (Array.isArray(answer.experience) ? answer : null);
  if (!r) return partOf(answer, 'letter', 'string') ?? recordText(text);
  const side = (...values) => values.filter((v) => typeof v === 'string' && v.trim()).join(' · ');
  const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
  const degree = ({ degree: d = '', field: f = '' }) => (inHan(d) ? `${f}${d}` : `${d} ${f}`);
  return [
    `# ${r.contact?.name ?? ''}`, side(r.contact?.location, r.contact?.email, r.contact?.phone, ...list(r.links).map((l) => l?.url)), side(r.headline),
    '## Summary', r.summary ?? '',
    '## Experience', ...list(r.experience).flatMap((x) => [`### ${side(x.title, x.company, x.location)}`, side(x.start, x.end), x.summary ?? '', ...list(x.highlights).map((h) => `- ${h}`)]),
    '## Projects', ...list(r.projects).flatMap((x) => [`### ${side(x.name)}`, x.description ?? '', x.link ?? '', ...list(x.highlights).map((h) => `- ${h}`)]),
    '## Education', ...list(r.education).map((x) => `- ${side(degree(x), x.school, x.start, x.end, x.gpa && `GPA ${x.gpa}`)}`),
    '## Skills', list(r.skills).join(', '),
  ].join('\n');
}
