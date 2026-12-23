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
});
