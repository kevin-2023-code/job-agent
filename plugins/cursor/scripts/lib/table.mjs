// The tab-separated tables under data/. The candidate may open one in a spreadsheet: a column they add
// is kept, and a file saved in another format is refused, never read as empty and written over.

import { existsSync, readFileSync } from 'node:fs';
import { writeWhole } from './files.mjs';

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
// A spreadsheet runs a cell that starts like a formula, and a posting's title is the employer's to write:
// =IMAGE("https://…"&A1) would send the row out. Written with an apostrophe in front, read without it.
// A quote before the sign changes nothing: the spreadsheet takes the quotes off first.
const guarded = (v) => (/^"*[=+\-@]/.test(v) && !/^[+-]?[\d\s.,%()-]+$/.test(v) ? `'${v}` : v);
const unguarded = (v) => (/^'"*[=+\-@]/.test(v) ? v.slice(1) : v);
// A spreadsheet puts a cell with a comma, a quote or a line break in quotes: "Acme, Inc.".
const CELL = /("(?:[^"\t]|"")*"(?=[\t\r\n]|$)|[^\t\r\n]*)(\t|\r\n?|\n|$)/g;
const unquote = (cell) => (/^"(?=[^]*(?:,|""|[\r\n]))[^]*"$/.test(cell) ? cell.slice(1, -1).replaceAll('""', '"') : cell).replace(/\s*[\r\n]+\s*/g, ' ');

const refused = (file, why, how) => new Error(`${file} can't be read: ${why}. Nothing was changed. ${how}, or move it away to start a new one.`);

function textOf(file) {
  const bytes = readFileSync(file);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.toString('utf16le', 2); // Excel's "Unicode Text"
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch {
    throw refused(file, 'it isn\'t UTF-8, so letters like "ü" would be lost', 'Save it as UTF-8 again (in Excel: "Unicode Text")');
  }
}

function cellsOf(text) {
  const lines = [[]];
  for (const [, cell, end] of text.matchAll(CELL)) {
    lines.at(-1).push(unquote(cell));
    if (end !== '\t') lines.push([]);
  }
  return lines.filter((cells) => cells.some((c) => c.trim()));
}

// A row the candidate typed or copied has no id, or another row's: it gets the next one, so that a command
// changes the row it was meant for. The same rows get the same ids until one of them is written.
function numbered(rows) {
  const taken = new Set();
  const own = rows.map((r) => { const id = r.id.trim(); const is = id !== '' && !taken.has(id); taken.add(id); return is ? id : ''; });
  let next = Number(nextId(rows));
  return rows.map((r, i) => ({ ...r, id: own[i] || String(next++) }));
}

/** The rows of a table, each an object by column; `needs` are the columns it can't be read without. */
export function readTable(file, needs) {
  if (!existsSync(file)) return [];
  const [header, ...lines] = cellsOf(textOf(file));
  if (!header) return [];
  const columns = header.map((c) => c.trim());
  const missing = needs.filter((c) => !columns.includes(c));
  if (missing.length) {
    throw refused(file, `its first line has no column ${missing.map((c) => `"${c}"`).join(', ')}. It should be tab-separated text; a spreadsheet may have saved it as CSV`, 'Save it as tab-separated text again');
  }
  return numbered(lines.map((cells) => {
    const row = {};
    for (const [i, c] of columns.entries()) if (c && columns.indexOf(c) === i) row[c] = unguarded(cells[i] ?? '');
    // What stands in a column without a name, or under a name used twice, is kept too.
    cells.forEach((v, i) => { if (v.trim() && (!columns[i] || columns.indexOf(columns[i]) !== i)) row[`column ${i + 1}`] = v; });
    return row;
  }));
}

export function writeTable(file, columns, rows) {
  const all = [...new Set([...columns, ...rows.flatMap(Object.keys)])].filter(Boolean);
  writeWhole(file, [all.join('\t'), ...rows.map((r) => all.map((c) => guarded(clean(r[c]))).join('\t'))].join('\n') + '\n');
}

export const nextId = (rows) => String(rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1);

// A spreadsheet rewrites 2027-01-10 its own way. "2027/1/10" and "10.01.2027" say which number is the month;
// for "1/10/2027" the table's other dates do, and when none does it stays as it is.
const YMD = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/;
const DMY = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const EITHER = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;
export const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
export function readDates(rows, ...columns) {
  const unclear = rows.flatMap((r) => columns.map((c) => EITHER.exec((r[c] ?? '').trim()))).filter(Boolean);
  const dayFirst = unclear.some((m) => m[1] > 12);
  const monthFirst = unclear.some((m) => m[2] > 12);
  const iso = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');
  const read = (v) => {
    let m;
    if ((m = YMD.exec(v))) return iso(m[1], m[2], m[3]);
    if ((m = DMY.exec(v))) return iso(m[3], m[2], m[1]);
    if ((m = EITHER.exec(v)) && dayFirst !== monthFirst) return dayFirst ? iso(m[3], m[2], m[1]) : iso(m[3], m[1], m[2]);
    return '';
  };
  return rows.map((r) => ({ ...r, ...Object.fromEntries(columns.filter((c) => c in r).map((c) => [c, read(r[c].trim()) || r[c]])) }));
}
