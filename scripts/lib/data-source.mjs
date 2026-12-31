// Whether the candidate works with TrueInterview or with their own files only:
// `apply.data_source` in profile/profile.yml. `install --local` writes it, so the skills and
// every later install keep to the choice.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseYaml } from './yaml-lite.mjs';

/** 'local', 'trueinterview' or null (no profile, no line, or a file that can't be parsed). */
export function savedSource(file) {
  if (!existsSync(file)) return null;
  try { return parseYaml(readFileSync(file, 'utf8'))?.apply?.data_source ?? null; } catch { return null; }
}

/** The profile's text with `apply.data_source` set and every other line as it was. */
export function withSource(text, source) {
  const lines = text.split('\n');
  const eol = text.includes('\r\n') ? '\r' : '';
  const at = lines.findIndex((l) => /^apply:\s*(#.*)?$/.test(l));
  if (at < 0) return `${text}${text && !text.endsWith('\n') ? `${eol}\n` : ''}${eol}\napply:${eol}\n  data_source: ${source}${eol}\n`;
  let first = null;
  for (let i = at + 1; i < lines.length && !/^[^\s#]/.test(lines[i]); i++) {
    const m = /^(\s+)data_source:\s*[^#\r]*?(\s*#.*|\s*)$/.exec(lines[i]);
    if (m) {
      lines[i] = `${m[1]}data_source: ${source}${m[2]}`;
      return lines.join('\n');
    }
    first ??= /^(\s+)[^\s#]/.exec(lines[i])?.[1];
  }
  lines.splice(at + 1, 0, `${first ?? '  '}data_source: ${source}${eol}`);
  return lines.join('\n');
}

/** Writes it; false when the file isn't there or would not read back as asked. */
export function saveSource(file, source) {
  if (!existsSync(file)) return false;
  const next = withSource(readFileSync(file, 'utf8'), source);
  try { if (parseYaml(next)?.apply?.data_source !== source) return false; } catch { return false; }
  writeFileSync(file, next);
  return true;
}
