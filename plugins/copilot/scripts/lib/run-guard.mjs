// What the daily run may do with the job-agent command.
//
// A run works with nobody watching, on pages strangers wrote, and the rule that lets it use
// `job-agent …` covers every command: the agents compare text, some the first word alone. So the
// command itself refuses, while the run's JOB_AGENT_SCHEDULED is set, what a run has no use for:
// whatever changes the installation, the TrueInterview connection or the schedule, and any file
// outside the workspace.
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { WORKSPACE } from './paths.mjs';

export const RUN_COMMANDS = ['where', 'changed', 'scan', 'check', 'discover', 'download', 'track', 'list', 'facts', 'pdf', 'kb', 'doctor'];

export const inRun = (env = process.env) => Boolean(env.JOB_AGENT_SCHEDULED);

/** Why the daily run can't use this command, or ''. */
export function refusedInRun(command, env = process.env) {
  if (!inRun(env) || RUN_COMMANDS.includes(command)) return '';
  return `The daily run can't use job-agent ${command}: it changes the setup, and nobody is watching. Go on without it; the candidate can run it themselves.`;
}

// The real place of a path, links followed as far as it exists.
function place(path) {
  let there = resolve(path);
  const rest = [];
  while (!existsSync(there) && dirname(there) !== there) {
    rest.unshift(basename(there));
    there = dirname(there);
  }
  try { return join(realpathSync(there), ...rest); } catch { return resolve(path); }
}

export function isInside(folder, path) {
  const from = relative(place(folder), place(path));
  return from !== '..' && !from.startsWith(`..${sep}`) && !isAbsolute(from);
}

/** The first of these files a run may not read or write, as a sentence, or ''. */
export function outsideRun(files, { env = process.env, workspace = WORKSPACE } = {}) {
  const out = inRun(env) ? files.find((f) => f && !isInside(workspace, f)) : undefined;
  return out ? `The daily run only reads and writes files in the workspace (${workspace}): ${out} is outside it.` : '';
}
