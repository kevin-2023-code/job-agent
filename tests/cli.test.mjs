import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// Runs the command line in an empty home folder, and says what it left there.
function run(...args) {
  const home = mkdtempSync(join(tmpdir(), 'job-agent-cli-'));
  try {
    const r = spawnSync(process.execPath, [join(root, 'bin/job-agent.mjs'), ...args], {
      cwd: home, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, JOB_AGENT_HOME: join(home, 'ws') },
    });
    return { code: r.status, out: r.stdout + r.stderr, left: readdirSync(home) };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

// `install --help` used to install, and `uninstall --help` to remove.
test('asking how a command is used never runs it', () => {
  const commands = [...run().out.matchAll(/^ {2}([a-z]+) {2,}/gm)].map((m) => m[1]);
  assert.ok(commands.includes('install') && commands.includes('scan') && commands.length > 15, commands.join(' '));
  for (const command of [...commands, 'setup']) {
    for (const args of [[command, '--help'], ['help', command]]) {
      const r = run(...args);
      assert.match(r.out, new RegExp(`^job-agent ${command === 'setup' ? 'init' : command}\\b`), `${args.join(' ')}: ${r.out.slice(0, 200)}`);
      assert.deepEqual(r.left, [], `${args.join(' ')} left something behind`);
    }
  }
});

test('the version is the package’s, and an unknown command says what there is', () => {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(run('--version').out.trim(), version);
  assert.equal(run('--help').code, 0);
  const wrong = run('instal');
  assert.equal(wrong.code, 1);
  assert.match(wrong.out, /^ {2}install /m);
});
