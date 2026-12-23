import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';

test('kb search reads the notes and the profile, never the people who may be named as references', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ja-kb-'));
  for (const dir of ['knowledge', 'profile']) mkdirSync(join(ws, dir));
  writeFileSync(join(ws, 'knowledge', 'acme.md'), '# Acme\n\nJordan runs the platform team.\n');
  writeFileSync(join(ws, 'profile', 'cv.md'), '# Alex Doe\n\nBuilt the platform with Jordan.\n');
  writeFileSync(join(ws, 'profile', 'references.md'), '| Name | Consent |\n| --- | --- |\n| Jordan Example | yes |\n');
  const search = (...terms) => spawnSync(process.execPath, [join(PKG_ROOT, 'scripts', 'kb.mjs'), 'search', ...terms], { encoding: 'utf8', cwd: ws, env: { ...process.env, JOB_AGENT_HOME: ws } }).stdout;
  assert.match(search('jordan'), /knowledge\/acme\.md/);
  assert.match(search('jordan'), /profile\/cv\.md/);
  assert.doesNotMatch(search('jordan'), /references\.md|Example/);
  assert.match(search('consent'), /No file mentions/);
  // Quoted words are a phrase; when nobody wrote it that way, its words.
  assert.doesNotMatch(search('platform team'), /cv\.md|word for word/);
  const words = search('jordan platform');
  assert.match(words, /^No file has "jordan platform" word for word; these have all the words:/);
  assert.match(words, /knowledge\/acme\.md[\s\S]*profile\/cv\.md|profile\/cv\.md[\s\S]*knowledge\/acme\.md/);
  assert.match(search('jordan payroll'), /No file mentions/);
});
