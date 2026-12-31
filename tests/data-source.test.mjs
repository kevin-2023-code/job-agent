// `install --local` is remembered: the profile says so, and a later install connects nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';
import { parseYaml } from '../scripts/lib/yaml-lite.mjs';
import { savedSource, withSource } from '../scripts/lib/data-source.mjs';

test('data_source: changed in place, added when missing, other lines untouched', () => {
  const text = 'name: A\napply:\n  fill_forms: true\n  data_source: trueinterview   # note\nagent:\n  data_source: other\n';
  assert.equal(withSource(text, 'local'), text.replace('data_source: trueinterview', 'data_source: local'));
  assert.equal(withSource('apply:\r\n    fill_forms: true\r\n', 'local'), 'apply:\r\n    data_source: local\r\n    fill_forms: true\r\n');
  assert.equal(parseYaml(withSource('name: A', 'local')).apply.data_source, 'local');
  assert.equal(savedSource(join(tmpdir(), 'no-such-profile.yml')), null);
});

test('installer: --local disconnects, is kept by a plain install, and --connect undoes it', () => {
  const home = mkdtempSync(join(tmpdir(), 'ja-local-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, 'AppData') };
  delete env.JOB_AGENT_HOME;
  const install = (...flags) => {
    const r = spawnSync(process.execPath, [join(PKG_ROOT, 'bin', 'job-agent.mjs'), 'install', '--agents', 'cursor', ...flags], { env, encoding: 'utf8', input: '' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const config = join(home, '.cursor', 'mcp.json');
  const connected = () => existsSync(config) && Boolean(JSON.parse(readFileSync(config, 'utf8')).mcpServers?.trueinterview);
  const profile = join(home, 'job-agent', 'profile', 'profile.yml');

  assert.match(install(), /your agent submits applications itself/);
  assert.ok(connected());
  assert.match(install('--local'), /nothing goes to TrueInterview/);
  assert.ok(!connected());
  assert.equal(savedSource(profile), 'local');
  install();
  assert.ok(!connected(), 'a plain install keeps to local');
  install('--connect');
  assert.ok(connected());
  assert.equal(savedSource(profile), 'trueinterview');
});

test('local answers: the example profile infers and stops before Submit', () => {
  const { agent } = parseYaml(readFileSync(join(PKG_ROOT, 'examples', 'profile.example.yml'), 'utf8'));
  assert.equal(agent.answer_mode, 'infer');
  assert.equal(agent.apply_by, 'me');
});
