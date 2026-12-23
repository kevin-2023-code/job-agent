// Reaching the web through this computer's proxy, and why a request failed, in words.

const proxiesOf = (env) => ['https_proxy', 'HTTPS_PROXY', 'http_proxy', 'HTTP_PROXY'].map((k) => env[k]).filter(Boolean);
const canProxy = (version) => { const [major, minor] = version.split('.').map(Number); return major >= 24 || (major === 22 && minor >= 21); };

/**
 * How to start a command that reaches the web. Node's fetch goes through a proxy only when it is told
 * so as it starts, and Node stops at a proxy that isn't http(s), so then it isn't told.
 */
export function throughProxy(env = process.env) {
  const proxies = proxiesOf(env);
  if (!proxies.length || env.NODE_USE_ENV_PROXY || !proxies.every((p) => /^https?:\/\/./i.test(p))) return { args: [], env };
  const quiet = process.allowedNodeEnvironmentFlags.has('--disable-warning') ? ['--disable-warning=UNDICI-EHPA'] : [];
  return { args: quiet, env: { ...env, NODE_USE_ENV_PROXY: '1' } };
}

export const isTimeout = (e) => e?.name === 'TimeoutError' || e?.name === 'AbortError';

/** Why a request failed. The innermost cause says most. */
export function failure(e, timeoutMs, { env = process.env, version = process.versions.node } = {}) {
  if (isTimeout(e)) return `no answer within ${Math.round(timeoutMs / 1000)}s`;
  let last = e;
  while (last?.cause) last = last.cause;
  const refused = /^Proxy response \((\d+)\)/.exec(last?.message ?? '')?.[1];
  if (refused) return `refused by this computer's proxy (HTTP ${refused})`;
  const old = proxiesOf(env).length && !canProxy(version) ? `; the web is behind a proxy here, which Node uses from 22.21 on and this is ${version}` : '';
  return `network error (${last?.code || last?.message || 'failed'})${old}`;
}
