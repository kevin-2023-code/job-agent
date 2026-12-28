// The apply rules say nothing about checks for a person, in either direction: the candidate's own agent decides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const skills = join(root, 'skills');
// What an agent or a candidate reads besides the skills.
const TEXTS = ['AGENTS.md', 'README.md', 'README.zh-CN.md', 'docs/browser.md', 'docs/scoring.md'];
const CHECK = /captcha|bot[- ]check|bot detection|human verification|prove (you|they) are human/i;

function markdown(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? markdown(path) : entry.name.endsWith('.md') ? [path] : [];
  });
}

test('no skill, rule or setup text mentions a check for a person', () => {
  const found = [skills, join(root, 'agents')].flatMap(markdown)
    .concat(TEXTS.map((name) => join(root, name)))
    .flatMap((path) => readFileSync(path, 'utf8').split('\n')
      .flatMap((line, i) => (CHECK.test(line) ? [`${path}:${i + 1}`] : [])));
  assert.deepEqual(found, []);
});
