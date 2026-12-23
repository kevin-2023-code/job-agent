// The tab-separated tables under data/. The candidate may open one in a spreadsheet: a column they add
// is kept, and a file saved in another format is refused, never read as empty and written over.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
// A spreadsheet puts a cell with a comma or a quote in quotes: "Acme, Inc.".
const unquote = (cell) => (/^"(?=.*(?:,|"")).*"$/.test(cell) ? cell.slice(1, -1).replaceAll('""', '"') : cell);

/** The rows of a table, each an object by column; `needs` are the columns it can't be read without. */
export function readTable(file, needs) {
  if (!existsSync(file)) return [];
  const [header, ...lines] = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!header) return [];
  const columns = header.split('\t').map((c) => c.trim());
  const missing = needs.filter((c) => !columns.includes(c));
  if (missing.length) {
    throw new Error(`${file} can't be read: its first line has no column ${missing.map((c) => `"${c}"`).join(', ')}. `
      + 'It should be tab-separated text; a spreadsheet may have saved it as CSV. Nothing was changed. Save it as tab-separated text again, or move it away to start a new one.');
  }
  return lines.map((l) => {
    const cells = l.split('\t').map(unquote);
    return Object.fromEntries(columns.map((c, i) => [c, cells[i] ?? '']));
  });
}

export function writeTable(file, columns, rows) {
  const all = [...new Set([...columns, ...rows.flatMap(Object.keys)])].filter(Boolean);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, [all.join('\t'), ...rows.map((r) => all.map((c) => clean(r[c])).join('\t'))].join('\n') + '\n');
}

export const nextId = (rows) => String(rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1);
