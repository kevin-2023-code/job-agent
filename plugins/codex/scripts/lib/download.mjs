// `job-agent download`: save a file TrueInterview linked (the résumé for a form) into the
// workspace. A form takes a file from disk, and a browser tool usually reads only the folder
// it was started in, so the résumé has to be in the workspace before a run can attach it.
//
// A daily run may use this without asking, so it takes little: a link of TrueInterview's own,
// a PDF or Word file by its first bytes, a size limit, and one folder to write to.

import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { failure } from './net.mjs';

export const FOLDER = join('output', 'files');
export const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

const toUrl = (input) => {
  try { return new URL(String(input ?? '').trim()); } catch { return null; }
};

/** Is this a file link of TrueInterview's: its own site, or (a server before MCP 1.40) a signed link into its file storage? */
export function isFileLink(input) {
  const u = toUrl(input);
  if (!u || u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  if (u.hostname === 'trueinterview.io' || u.hostname.endsWith('.trueinterview.io')) return true;
  return /^[a-z0-9]{20}\.supabase\.co$/.test(u.hostname) && u.pathname.startsWith('/storage/v1/object/sign/');
}

const TYPES = [
  { ext: '.pdf', starts: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { ext: '.docx', starts: [0x50, 0x4b, 0x03, 0x04] }, // a zip, which a .docx is
  { ext: '.doc', starts: [0xd0, 0xcf, 0x11, 0xe0] },
];
export const typeOf = (bytes) => TYPES.find((t) => t.starts.every((b, i) => bytes[i] === b))?.ext ?? '';

/** A plain file name with the right ending: no folders, nothing a file system refuses. The employer sees it. */
export function fileName(wanted, ext) {
  const base = String(wanted ?? '').split(/[/\\]/).at(-1)
    .replace(/[<>:"|?*\u0000-\u001f\u007f-\u009f]/g, '_')
    .replace(/\.(pdf|docx?)$/i, '')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return `${[...base].slice(0, 100).join('') || 'Resume'}${ext}`;
}

const nameInLink = (url) => {
  const u = toUrl(url);
  const last = u?.pathname.split('/').at(-1) ?? '';
  try { return u?.searchParams.get('download') || decodeURIComponent(last); } catch { return last; }
};

// The address names no candidate; the answer's header has the file's own name.
const nameInHeader = (res) => {
  const header = res.headers.get('content-disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  try { return encoded ? decodeURIComponent(encoded) : /filename="([^"]+)"/i.exec(header)?.[1] ?? ''; } catch { return ''; }
};

/** Fetch the file and save it under <workspace>/output/files. Returns { path, filename, bytes }; throws with what to do next. */
export async function downloadFile(url, { workspace, as = '', timeoutMs = TIMEOUT_MS } = {}) {
  if (!isFileLink(url)) throw new Error('Not a TrueInterview file link. Pass resume_file.url exactly as prepare_application gave it, in quotes.');
  let res;
  try {
    res = await globalThis.fetch(String(url).trim(), { headers: { 'user-agent': 'job-agent' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new Error(`The file didn't download: ${failure(e, timeoutMs)}. Try once more.`);
  }
  if ([400, 401, 403, 404, 410].includes(res.status)) throw new Error(`The link no longer works (HTTP ${res.status}): it lasts an hour. Call prepare_application again for a fresh one.`);
  if (res.status !== 200) throw new Error(`The file didn't download: HTTP ${res.status}. Try once more.`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('The file is over 10 MB: not saved.');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error('The file is over 10 MB: not saved.');
  const ext = typeOf(bytes);
  if (!ext) throw new Error('The link answered with something that is not a PDF or Word file: not saved.');
  const filename = fileName(as || nameInHeader(res) || nameInLink(url), ext);
  const dir = join(workspace, FOLDER);
  const path = join(dir, filename);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.${process.pid}.part`);
  writeFileSync(tmp, bytes);
  renameSync(tmp, path);
  return { path, filename, bytes: bytes.length };
}
