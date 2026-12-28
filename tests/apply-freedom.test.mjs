// The apply rules say nothing about checks for a person, in either direction: the candidate's own agent decides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const skills = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills');
const CHECK = /captcha|bot[- ]check|bot detection|human verification|prove (you|they) are human/i;
// Generated from AGENTS.md.
const GENERATED = 'job-agent';

function markdown(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? markdown(path) : entry.name.endsWith('.md') ? [path] : [];
  });
}

test('no skill mentions a check for a person', () => {
  const found = readdirSync(skills)
    .filter((name) => name !== GENERATED)
    .flatMap((name) => markdown(join(skills, name)))
    .flatMap((path) => readFileSync(path, 'utf8').split('\n')
      .flatMap((line, i) => (CHECK.test(line) ? [`${path}:${i + 1}`] : [])));
  assert.deepEqual(found, []);
});
