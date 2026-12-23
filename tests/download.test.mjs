import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_BYTES, downloadFile, fileName, isFileLink, typeOf } from '../scripts/lib/download.mjs';

const LINK = 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/exports/u/1.pdf?token=t&download=Ana_Diaz_Resume.pdf';
const PDF = Buffer.from('%PDF-1.7\nhello');
const file = (body, status = 200, headers = {}) => new Response(body, { status, headers });

async function withFetch(handler, fn) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => { calls.push({ url: String(url), opts }); return handler(String(url)); };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}
const workspace = () => mkdtempSync(join(tmpdir(), 'job-agent-dl-'));

test('download takes TrueInterview file links and no other', () => {
  for (const ok of [LINK, 'https://trueinterview.io/files/x.pdf', 'https://trueinterview.io/api/mcp/files/abc/Resume.pdf', 'https://files.trueinterview.io/x.pdf']) assert.equal(isFileLink(ok), true, ok);
  for (const no of [
    'http://trueinterview.io/x.pdf', 'https://eviltrueinterview.io/x.pdf', 'https://trueinterview.io.evil.com/x.pdf',
    'https://user:pw@trueinterview.io/x.pdf', 'https://trueinterview.io:8443/x.pdf',
    // The storage host's other paths (a public bucket, an API) are not signed file links.
    'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/a/1.pdf', 'https://abcdefghijklmnopqrst.supabase.co/rest/v1/x',
    'https://example.com/resume.pdf', 'file:///etc/passwd', 'resume.pdf', '', undefined,
  ]) assert.equal(isFileLink(no), false, String(no));
});

test('the saved name is a plain file name, whatever the link or the caller says', () => {
  assert.equal(fileName('Ana_Diaz_Resume.pdf', '.pdf'), 'Ana_Diaz_Resume.pdf');
  assert.equal(fileName('../../.bashrc', '.pdf'), 'bashrc.pdf');
  assert.equal(fileName('C:\\x\\cv.docx', '.docx'), 'cv.docx');
  assert.equal(fileName('a:b?.pdf', '.pdf'), 'a_b_.pdf');
  assert.equal(fileName('简历 张三.pdf', '.pdf'), '简历 张三.pdf');
  // The ending follows what the file is, not what it is called.
  assert.equal(fileName('cv.doc', '.pdf'), 'cv.pdf');
  for (const empty of ['', '.pdf', '..', undefined]) assert.equal(fileName(empty, '.pdf'), 'Resume.pdf');
});

test('download saves the file in output/files under the name the link gives, and asks for no redirect', async () => {
  const ws = workspace();
  await withFetch(() => file(PDF), async (calls) => {
    const r = await downloadFile(` ${LINK} `, { workspace: ws });
    assert.equal(r.path, join(ws, 'output', 'files', 'Ana_Diaz_Resume.pdf'));
    assert.deepEqual(readFileSync(r.path), PDF);
    assert.equal(calls[0].opts.redirect, 'error');
    // The same résumé again replaces the first copy and leaves nothing half-written.
    await downloadFile(LINK, { workspace: ws });
    assert.deepEqual(readdirSync(join(ws, 'output', 'files')), ['Ana_Diaz_Resume.pdf']);
    assert.equal((await downloadFile(LINK, { workspace: ws, as: 'Letter.pdf' })).filename, 'Letter.pdf');
  });
});

test('a link that ran out, a page instead of a file, and a huge file are said and not saved', async () => {
  const cases = [
    [() => file('{"error":"InvalidJWT"}', 400), /prepare_application again/],
    [() => file('<html>sign in</html>'), /not a PDF or Word file/],
    [() => file(PDF, 200, { 'content-length': String(MAX_BYTES + 1) }), /over 10 MB/],
    [() => file(PDF, 503), /HTTP 503/],
    [() => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); }, /ENOTFOUND/],
  ];
  for (const [handler, message] of cases) {
    const ws = workspace();
    await withFetch(handler, () => assert.rejects(downloadFile(LINK, { workspace: ws }), message));
    assert.equal(existsSync(join(ws, 'output')), false, String(message));
  }
  await withFetch(() => file(PDF), async (calls) => {
    await assert.rejects(downloadFile('https://example.com/resume.pdf', { workspace: workspace() }), /Not a TrueInterview file link/);
    assert.equal(calls.length, 0, 'a link of someone else is never requested');
  });
});

test('typeOf reads PDF, .docx and .doc from their first bytes', () => {
  assert.equal(typeOf(PDF), '.pdf');
  assert.equal(typeOf(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0])), '.docx');
  assert.equal(typeOf(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])), '.doc');
  assert.equal(typeOf(Buffer.from('MZ')), '');
});

test('a link on our own site is saved under the name its answer gives, else the plain one in the address', async () => {
  const own = 'https://trueinterview.io/api/mcp/files/abc/Resume.pdf';
  const headers = { 'content-disposition': `attachment; filename="Ana_Diaz_Resume.pdf"; filename*=UTF-8''Ana_Diaz_Resume.pdf` };
  const save = (answer) => withFetch(() => answer, () => downloadFile(own, { workspace: workspace() }));
  assert.equal((await save(file(PDF, 200, headers))).filename, 'Ana_Diaz_Resume.pdf');
  assert.equal((await save(file(PDF))).filename, 'Resume.pdf');
});
