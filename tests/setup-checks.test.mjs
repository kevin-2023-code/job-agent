// What the installer refuses, and what of the candidate's it keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { MCP_ADDRESS, hasKey, isOurSkill, mcpAddress } from '../scripts/lib/setup-checks.mjs';

test('--url takes TrueInterview or a server on this computer, and nothing a shell or a config would read', () => {
  assert.equal(mcpAddress(undefined), MCP_ADDRESS);
  for (const ok of [MCP_ADDRESS, 'https://trueinterview.io/api/mcp/key', 'http://localhost:3000/api/mcp', 'http://127.0.0.1:3000/api/mcp']) assert.equal(mcpAddress(ok), ok);
  for (const no of [
    'https://example.com/api/mcp', 'http://trueinterview.io/api/mcp', 'https://trueinterview.io.evil.com/api/mcp', 'https://trueinterview.io:8443/api/mcp',
    'https://sandbox.trueinterview.io/api/mcp', 'https://a:b@trueinterview.io/api/mcp',
    'https://trueinterview.io/api/mcp & calc.exe', 'https://trueinterview.io/api/mcp"\n[x]', 'https://trueinterview.io/%PATH%', 'https://trueinterview.io/api/mcp?a=$(id)',
    '', true,
  ]) assert.equal(mcpAddress(no), '', String(no));
});

test('an entry with a key of its own is told from the plain one', () => {
  assert.equal(hasKey({ type: 'http', url: 'https://trueinterview.io/api/mcp', headers: { Authorization: 'Bearer k' } }), true);
  assert.equal(hasKey({ url: 'https://trueinterview.io/api/mcp/key' }), true);
  assert.equal(hasKey({ httpUrl: 'https://trueinterview.io/api/mcp' }), false);
  assert.equal(hasKey({ url: 'https://trueinterview.io/api/mcp', headers: {} }), false);
  assert.equal(hasKey(undefined), false);
});

test('every skill of ours is known as ours', () => {
  for (const name of readdirSync(join(PKG_ROOT, 'skills'))) assert.equal(isOurSkill(join(PKG_ROOT, 'skills', name)), true, name);
});

test('installer: a skill of the candidate\'s under one of our names comes back, and a key in a config stays', () => {
  const home = mkdtempSync(join(tmpdir(), 'ja-own-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, 'AppData') };
  delete env.JOB_AGENT_HOME;
  const job = (...args) => spawnSync(process.execPath, [join(PKG_ROOT, 'bin', 'job-agent.mjs'), ...args], { env, encoding: 'utf8', input: '' });
  const skills = join(home, '.agents', 'skills');
  const mine = join(skills, 'job-prep', 'SKILL.md');
  mkdirSync(join(skills, 'job-prep'), { recursive: true });
  writeFileSync(mine, 'my own interview notes\n');
  mkdirSync(join(home, '.cursor'));
  const keyed = { url: 'https://trueinterview.io/api/mcp', headers: { Authorization: 'Bearer my-key' } };
  writeFileSync(join(home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { trueinterview: keyed } }));

  for (let n = 0; n < 2; n++) assert.equal(job('install', '--agents', 'cursor', '--yes').status, 0); // twice: the second finds ours
  assert.match(readFileSync(mine, 'utf8'), /TrueInterview|job-agent/);
  assert.deepEqual(readdirSync(join(home, '.agents', 'skills-replaced-by-job-agent')), ['job-prep']);
  assert.deepEqual(JSON.parse(readFileSync(join(home, '.cursor', 'mcp.json'), 'utf8')).mcpServers.trueinterview, keyed);

  assert.equal(job('uninstall', '--agents', 'cursor').status, 0);
  assert.equal(readFileSync(mine, 'utf8'), 'my own interview notes\n');
  assert.equal(existsSync(join(skills, 'job-apply')), false);

  assert.equal(job('install', '--agents', 'cursor', '--yes', '--url', 'https://example.com/mcp').status, 1);
  assert.equal(existsSync(join(skills, 'job-apply')), false, 'nothing is written after a refused address');
});
