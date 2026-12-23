// The example person in examples/. `job-agent init` copies them into the workspace, so whatever
// reads the candidate's files has to tell the two apart: nobody should apply with a stranger's
// email, or tell a stranger's story.

import { readFileSync } from 'node:fs';
import { pkg } from './paths.mjs';
import { parseYaml } from './yaml-lite.mjs';

const example = (name) => readFileSync(pkg('examples', name), 'utf8');

// A file that is still the example's own. A real Alex Chen has another email.
export const isExample = (text) => text.includes('Acme Analytics') || (/^name: *Alex Chen *$/m.test(text) && /^email: *alex@example\.com *$/m.test(text));

const CONTACTS = { email: 'alex@example.com', 'LinkedIn link': 'linkedin.com/in/example', 'GitHub link': 'github.com/example' };
/** The example's contact details left in a file that is otherwise the candidate's. */
export const exampleContacts = (text) => Object.entries(CONTACTS)
  .filter(([, value]) => new RegExp(`(?<![\\w+-])${value.replace(/[.]/g, '\\.')}(?![\\w-])`, 'i').test(text)).map(([what]) => what);
export const EXAMPLE_CONTACTS = Object.values(CONTACTS);

// What an application would state from the profile. One value the same as the example's can be a
// coincidence, so these are for the candidate to confirm.
const STATED = ['location', 'targets.roles', 'compensation.base_min', 'compensation.total_target', 'work_authorization.status', 'work_authorization.notice_period', 'deal_breakers', 'saved_answers.salary_expectation'];
export function exampleValues(profile) {
  const at = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
  const theirs = parseYaml(example('profile.example.yml'));
  return STATED.filter((path) => at(profile, path) !== undefined && JSON.stringify(at(profile, path)) === JSON.stringify(at(theirs, path)));
}

/** stories.md without the example's stories. */
export function ownStories(text) {
  const headings = new Set(example('stories.example.md').match(/^## .+$/gm).map((h) => h.trim()));
  return text.replace(/\r\n/g, '\n').split(/^(?=## )/m).filter((part) => !headings.has(part.split('\n', 1)[0].trim())).join('');
}
