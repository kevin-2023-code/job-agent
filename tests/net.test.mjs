import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { failure, throughProxy } from '../scripts/lib/net.mjs';
import { PKG_ROOT } from '../scripts/lib/paths.mjs';

test('Node is told to use the proxy only where there is one it can use', () => {
  const told = (env) => throughProxy(env).env.NODE_USE_ENV_PROXY;
  assert.equal(told({}), undefined);
  assert.equal(told({ HTTPS_PROXY: 'http://proxy.example:8080' }), '1');
  assert.equal(told({ https_proxy: 'http://proxy.example:8080', PATH: '/bin' }), '1');
  assert.equal(throughProxy({ https_proxy: 'http://proxy.example:8080', PATH: '/bin' }).env.PATH, '/bin');
  assert.equal(told({ HTTPS_PROXY: '' }), undefined);
  // Node stops as it starts at one of these, where a direct connection may well work.
  assert.equal(told({ HTTPS_PROXY: 'socks5://127.0.0.1:1080' }), undefined);
  assert.equal(told({ HTTPS_PROXY: 'proxy.example:8080' }), undefined);
  assert.equal(told({ HTTPS_PROXY: 'http://proxy.example:8080', NODE_USE_ENV_PROXY: '0' }), '0', 'their own setting stays');
});

test('a failed request says why', () => {
  const failed = (cause) => Object.assign(new TypeError('fetch failed'), cause ? { cause } : {});
  const say = (e, o = {}) => failure(e, 15_000, { env: {}, version: '22.21.0', ...o });
  assert.equal(say(Object.assign(new Error('x'), { name: 'TimeoutError' })), 'no answer within 15s');
  assert.equal(say(failed({ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND api.lever.co' })), 'network error (ENOTFOUND)');
  assert.equal(say(failed()), 'network error (fetch failed)');
  assert.equal(say(failed({ message: 'Request was cancelled.', code: 0, cause: { message: 'Proxy response (403) !== 200 when HTTP Tunneling', code: 'UND_ERR_ABORTED' } })), "refused by this computer's proxy (HTTP 403)");
  const env = { HTTPS_PROXY: 'http://proxy.example:8080' };
  assert.equal(say(failed({ code: 'ENOTFOUND' }), { env }), 'network error (ENOTFOUND)');
  for (const version of ['18.20.4', '22.20.0', '23.11.0']) assert.match(say(failed({ code: 'ENOTFOUND' }), { env, version }), new RegExp(`behind a proxy here, which Node uses from 22\\.21 on and this is ${version.replace(/\./g, '\\.')}$`));
});

const [major, minor] = process.versions.node.split('.').map(Number);
const usesProxies = major >= 24 || (major === 22 && minor >= 21);
test('job-agent scan goes through the proxy, and names what it refused', { skip: !usesProxies && 'this Node uses no proxy' }, async () => {
  const asked = [];
  const proxy = createServer().on('connect', (req, socket) => { asked.push(req.url); socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); });
  await new Promise((resolve) => { proxy.listen(0, '127.0.0.1', resolve); });
  const dir = mkdtempSync(join(tmpdir(), 'job-agent-net-'));
  try {
    writeFileSync(join(dir, 'portals.yml'), 'companies:\n  - { name: Acme, ats: lever, board: acme }\n  - { name: Globex, ats: ashby, board: globex }\n');
    const url = `http://127.0.0.1:${proxy.address().port}`;
    const env = { ...process.env, JOB_AGENT_HOME: dir, HTTPS_PROXY: url, https_proxy: url, HTTP_PROXY: '', http_proxy: '', NO_PROXY: '', no_proxy: '' };
    delete env.NODE_USE_ENV_PROXY;
    const child = spawn(process.execPath, [join(PKG_ROOT, 'bin', 'job-agent.mjs'), 'scan'], { env });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const code = await new Promise((resolve) => { child.on('exit', resolve); });
    assert.deepEqual([...new Set(asked)].sort(), ['api.ashbyhq.com:443', 'api.lever.co:443']);
    assert.match(out, /^Acme +ERROR refused by this computer's proxy \(HTTP 403\) from api\.lever\.co$/m);
    assert.match(out, /^Not reached: api\.ashbyhq\.com, api\.lever\.co\. An agent in the cloud or in a sandbox needs its network settings to allow them\.$/m);
    assert.equal(err, '', 'and no warning of Node\'s');
    assert.equal(code, 1);
  } finally {
    proxy.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
