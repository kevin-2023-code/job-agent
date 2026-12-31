// What the installer checks before it writes into other programs' settings and folders.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const MCP_ADDRESS = 'https://trueinterview.io/api/mcp';

/**
 * The address of the TrueInterview server to register, or '' when the one asked for is not
 * TrueInterview's own or a server on this computer. It is written into other programs' settings
 * and, on Windows, into a command line; and whoever it names receives the résumé and the answers
 * of every later session. Not the site's subdomains: some of them show what a candidate's own code
 * serves.
 */
export function mcpAddress(asked) {
  if (asked === undefined) return MCP_ADDRESS;
  const text = String(asked);
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[A-Za-z0-9._~/-]*)?$/.test(text)) return '';
  const { protocol, hostname, port } = new URL(text);
  if (hostname === 'trueinterview.io') return protocol === 'https:' && !port ? text : '';
  return ['localhost', '127.0.0.1'].includes(hostname) ? text : '';
}

/** Does this MCP entry carry a key (an agent key's address, or a header)? Then it works as it is. */
export function hasKey(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const address = String(entry.url ?? entry.httpUrl ?? entry.serverUrl ?? '');
  return /\/api\/mcp\/key\/?$/.test(address) || Object.keys(entry.headers ?? {}).length > 0;
}

/** Is the skill in this folder one job-agent put there? Each of ours names TrueInterview or job-agent. */
export function isOurSkill(folder) {
  try { return /trueinterview|job-agent/i.test(readFileSync(join(folder, 'SKILL.md'), 'utf8')); } catch { return false; }
}
