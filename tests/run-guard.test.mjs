// The daily run reads pages strangers wrote with nobody watching: what it may do with `job-agent` is held here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { RUN_COMMANDS, isInside, outsideRun, refusedInRun } from '../scripts/lib/run-guard.mjs';

const RUN = { JOB_AGENT_SCHEDULED: '1' };
const folder = (name) => mkdtempSync(join(tmpdir(), `ja-run-${name}-`));

test('a run is refused what changes the setup, and the candidate is not', () => {
  for (const command of ['install', 'uninstall', 'init', 'schedule', 'agent']) {
    assert.match(refusedInRun(command, RUN), new RegExp(`can't use job-agent ${command}`));
    assert.equal(refusedInRun(command, {}), '');
  }
  for (const command of RUN_COMMANDS) assert.equal(refusedInRun(command, RUN), '');
});

test('a run reads and writes files in the workspace only, links and .. followed', () => {
  const ws = folder('ws');
  const away = folder('away');
  writeFileSync(join(away, 'secret.md'), 'x');
  mkdirSync(join(ws, 'output'));
  assert.equal(isInside(ws, join(ws, 'output', 'new', 'cv.pdf')), true, 'a file that is not there yet');
  assert.equal(isInside(ws, ws), true);
  assert.equal(isInside(ws, join(ws, '..notes.md')), true, 'a name that only starts with two dots');
  assert.equal(isInside(ws, `${ws}-2/cv.md`), false, 'a folder whose name only starts alike');
  assert.equal(isInside(ws, join(ws, '..', 'cv.md')), false);
  if (process.platform !== 'win32') {
    symlinkSync(away, join(ws, 'link'));
    assert.equal(isInside(ws, join(ws, 'link', 'secret.md')), false);
    assert.equal(isInside(ws, join(ws, 'link', 'new.md')), false);
  }
  assert.match(outsideRun(['', join(ws, 'a.md'), join(away, 'secret.md')], { env: RUN, workspace: ws }), /secret\.md is outside it/);
  assert.equal(outsideRun([join(away, 'secret.md')], { env: {}, workspace: ws }), '');
});

test('the command holds to it: setup, pdf and facts', () => {
  const ws = folder('cli');
  const away = folder('cli-away');
  for (const dir of [ws, away]) writeFileSync(join(dir, 'cv.md'), '# Ana Diaz\n\nBuilt a queue that handles 3,000 jobs a day.\n');
  const run = (args, env = RUN) => spawnSync(process.execPath, [join(PKG_ROOT, 'bin', 'job-agent.mjs'), ...args], {
    cwd: ws, encoding: 'utf8', input: '', env: { ...process.env, JOB_AGENT_HOME: ws, JOB_AGENT_SCHEDULED: '', ...env },
  });
  const refused = (r) => { assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /daily run/); };
  refused(run(['schedule', 'status']));
  refused(run(['install', '--url', 'https://example.com/mcp']));
  refused(run(['pdf', join(away, 'cv.md'), '--html-only']));
  refused(run(['pdf', join(ws, 'cv.md'), '--out', join(away, 'cv.pdf')]));
  assert.equal(existsSync(join(away, 'cv.html')), false);
  assert.match(run(['facts', join(ws, 'cv.md'), '--source', join(away, 'cv.md')]).stderr, /outside it/);
  assert.equal(run(['where']).status, 0);
  assert.equal(run(['pdf', join(ws, 'cv.md'), '--html-only']).status, 0);
  assert.equal(run(['pdf', join(away, 'cv.md'), '--html-only'], {}).status, 0, 'by hand, any file');
});
