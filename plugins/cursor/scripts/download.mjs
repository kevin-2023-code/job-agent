#!/usr/bin/env node
// Save the résumé file TrueInterview linked into the workspace, so a browser tool can attach
// it to a form. Prints the saved file's full path.
//   node scripts/download.mjs '<link>' [--as <filename>] [--json]
// Exit code: 0 saved, 1 not saved (the message says what to do), 2 bad usage.

import { WORKSPACE, parseArgs } from './lib/paths.mjs';
import { FOLDER, downloadFile } from './lib/download.mjs';

const args = parseArgs(process.argv.slice(2));
// A switch: `--json <link>` would otherwise take the link as its value.
if (typeof args.json === 'string') { args._.unshift(args.json); args.json = true; }

const url = args._[0];
if (!url || args.help) {
  console.log(`job-agent download '<link>' [--as <filename>] [--json]

Saves the résumé file from a TrueInterview link (resume_file.url) in ${FOLDER} in your
workspace and prints its path: a browser tool uploads a file from disk, and usually reads
only the folder it was started in. PDF and Word files only. Keep the quotes around the link.`);
  process.exitCode = url ? 0 : 2;
} else {
  try {
    const saved = await downloadFile(url, { workspace: WORKSPACE, as: typeof args.as === 'string' ? args.as : '' });
    console.log(args.json ? JSON.stringify(saved, null, 2) : saved.path);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
