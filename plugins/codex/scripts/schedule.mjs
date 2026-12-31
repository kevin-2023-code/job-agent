#!/usr/bin/env node
// job-agent schedule: run the job search every day, unattended, with the agent CLI you use.
//
//   job-agent schedule install [--agent claude|codex|gemini|copilot|opencode|cursor] [--time 9:00]
//                              [--days daily|weekdays] [--max-minutes 120] [--dry-run]
//   job-agent schedule status
//   job-agent schedule run [--now]      what the OS scheduler starts; --now runs it right away
//   job-agent schedule remove [--dry-run]
//
// The OS scheduler (launchd, a systemd user timer or crontab, Task Scheduler) starts
// `node <job-agent> schedule run`; the runner decides whether today's run is due, starts
// the agent headless with the run prompt and only the tools a run needs, and writes the
// log and the agent's summary to <workspace>/runs/. Your settings on TrueInterview (mode,
// who sends, minimum match score, applications per day) decide what each run does.

import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, platform, userInfo } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { PKG_ROOT, WORKSPACE, parseArgs } from './lib/paths.mjs';
import { PACK_HOME, copyPack, isNpxCopy } from './lib/pack.mjs';
import {
  AGENT_ORDER, AGENT_RUNNERS, CRON_MARK, LABEL, TASK_NAME,
  codexPlugins, codexServers, commandLine, cronLine, geminiPolicy, hhmm, isDue, jobAgentCommands, launchdPlist, launcher, localDate, localStamp, mergeCrontab,
  nextRun, pad, parseDays, parseTime, runPrompt, systemdUnits, utf16le, windowsTaskXml,
} from './lib/schedule.mjs';

const args = parseArgs(process.argv.slice(2));
const sub = args._[0] ?? 'status';
const DRY = Boolean(args['dry-run']);
const OS = platform();
const HOME = homedir();
const STATE_FILE = join(PACK_HOME, 'schedule.json');
const LOCK_FILE = join(PACK_HOME, 'schedule.lock');
// The folder with the run's own `job-agent` command (see launcher in lib/schedule.mjs).
const RUN_BIN = join(PACK_HOME, 'run-bin');

const log = (s = '') => console.log(s);
const step = (s) => console.log(`  ${DRY ? '[dry-run] ' : ''}${s}`);

function which(cmd) {
  const r = OS === 'win32'
    ? spawnSync('where', [cmd], { encoding: 'utf8' })
    : spawnSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' });
  if (r.status !== 0 || !r.stdout.trim()) return null;
  const lines = r.stdout.trim().split(/\r?\n/);
  // Windows: `where` may list an extension-less shell script first; take what Windows can start.
  return OS === 'win32' ? (lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) ?? lines[0]) : lines[0];
}

function sh(cmd, cmdArgs, opts = {}) {
  step(`$ ${commandLine(cmd, cmdArgs)}`);
  if (DRY) return { status: 0, stdout: '', stderr: '' };
  return spawnSync(cmd, cmdArgs, { encoding: 'utf8', ...opts });
}

function writeFile(path, content) {
  step(`write ${path}`);
  if (DRY) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const readState = () => (existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : null);
const saveState = (state) => { mkdirSync(PACK_HOME, { recursive: true }); writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n'); };

// The copy of job-agent the OS starts. An npx copy lives in a cache that gets cleaned, so
// the schedule points at the installed copy in ~/.job-agent, made (or refreshed) from the npx
// copy when that is what runs; a clone with no installed copy is used where it is.
function jobAgentEntry() {
  const installed = join(PACK_HOME, 'bin', 'job-agent.mjs');
  if (isNpxCopy()) {
    step(`copy job-agent → ${PACK_HOME}`);
    if (!DRY) copyPack(PKG_ROOT, PACK_HOME);
    return installed;
  }
  if (existsSync(installed)) return installed;
  return join(PKG_ROOT, 'bin', 'job-agent.mjs');
}

function chooseAgent() {
  if (typeof args.agent === 'string') {
    const id = args.agent === 'cursor-agent' ? 'cursor' : args.agent;
    if (!AGENT_RUNNERS[id]) {
      console.error(`--agent ${args.agent}: not one that can run on a schedule. Use one of: ${AGENT_ORDER.join(', ')}.`);
      console.error('VS Code, Windsurf and the desktop chat apps have no headless mode: use their own scheduled tasks, or run when you ask.');
      process.exit(1);
    }
    return id;
  }
  const found = AGENT_ORDER.find((id) => which(AGENT_RUNNERS[id].bin));
  if (!found) {
    console.error(`No agent CLI found that can run on a schedule (${AGENT_ORDER.map((id) => AGENT_RUNNERS[id].bin).join(', ')}).`);
    console.error('Install one, or pick it with --agent.');
    process.exit(1);
  }
  return found;
}

function cliVersion(cli) {
  const script = OS === 'win32' && /\.(cmd|bat)$/i.test(cli);
  const r = script
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${winQuote(cli)} --version"`], { encoding: 'utf8', timeout: 20_000, windowsVerbatimArguments: true, windowsHide: true })
    : spawnSync(cli, ['--version'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  return r.status === 0 ? r.stdout.trim() : '';
}

const files = {
  plist: join(HOME, 'Library', 'LaunchAgents', `${LABEL}.plist`),
  service: join(HOME, '.config', 'systemd', 'user', 'job-agent.service'),
  timer: join(HOME, '.config', 'systemd', 'user', 'job-agent.timer'),
  taskXml: join(PACK_HOME, 'schedule-task.xml'),
  geminiPolicy: join(HOME, '.gemini', 'policies', 'job-agent.toml'),
};

// What each agent needs beside its command line: the MCP servers and plugins Codex has
// configured (only those get an approval override), and environment variables (OpenCode's
// permissions).
function runContext(state, summaryFile) {
  const named = OS !== 'win32';
  const ctx = { prompt: state.prompt ?? runPrompt(state.jobAgent, named), workspace: state.workspace, jobAgent: state.jobAgent, home: HOME, launcher: named, summaryFile };
  if (state.agent === 'codex') {
    const config = join(process.env.CODEX_HOME || join(HOME, '.codex'), 'config.toml');
    const toml = existsSync(config) ? readFileSync(config, 'utf8') : '';
    ctx.servers = codexServers(toml);
    ctx.plugins = codexPlugins(toml);
  }
  // Read at each run: OpenCode updates itself, and 1.x and 2.x take their permissions differently.
  if (state.agent === 'opencode') ctx.version = cliVersion(state.cli);
  return ctx;
}

// macOS keeps background jobs out of these folders unless the user grants access.
const PROTECTED_MAC = ['Desktop', 'Documents', 'Downloads', join('Library', 'Mobile Documents')].map((d) => join(HOME, d));

const hasSystemdUser = () => !DRY && spawnSync('systemctl', ['--user', 'show-environment'], { encoding: 'utf8' }).status === 0;

// ---------- install ----------

function install() {
  const agent = chooseAgent();
  const runner = AGENT_RUNNERS[agent];
  const cli = which(runner.bin);
  if (!cli) { console.error(`${runner.label} (${runner.bin}) is not on PATH here.`); process.exit(1); }
  const jobAgent = jobAgentEntry();
  const time = parseTime(args.time ?? '9:00');
  const days = parseDays(args.days);
  const maxMinutes = Math.max(10, Math.min(360, Number(args['max-minutes']) || 120));
  const env = { PATH: process.env.PATH ?? '', JOB_AGENT_HOME: WORKSPACE, ...(process.env.HOME ? { HOME: process.env.HOME } : {}) };
  const state = {
    version: 1, agent, cli, node: process.execPath, jobAgent, workspace: WORKSPACE,
    time, days, maxMinutes, env, os: OS, installed: new Date().toISOString(),
    lastRunDate: readState()?.lastRunDate ?? null, lastRun: readState()?.lastRun ?? null,
  };
  const spec = { node: state.node, jobAgent, time, days, env };

  log(`job-agent schedule install${DRY ? ' (dry run: nothing is changed)' : ''}\n`);
  let mechanism;
  if (OS === 'darwin') {
    mechanism = 'launchd';
    writeFile(files.plist, launchdPlist({ ...spec, logFile: join(PACK_HOME, 'schedule-launchd.log') }));
    const uid = process.getuid?.() ?? userInfo().uid;
    sh('launchctl', ['bootout', `gui/${uid}/${LABEL}`]);
    const r = sh('launchctl', ['bootstrap', `gui/${uid}`, files.plist]);
    if (r.status !== 0) sh('launchctl', ['load', '-w', files.plist]);
  } else if (OS === 'win32') {
    mechanism = 'Task Scheduler';
    step(`write ${files.taskXml}`);
    if (!DRY) { mkdirSync(PACK_HOME, { recursive: true }); writeFileSync(files.taskXml, utf16le(windowsTaskXml({ ...spec, user: `${process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\` : ''}${userInfo().username}` }))); }
    const r = sh('schtasks', ['/Create', '/TN', TASK_NAME, '/XML', files.taskXml, '/F']);
    if (r.status !== 0) { console.error(`schtasks failed: ${(r.stderr || r.stdout || '').trim()}`); process.exit(1); }
  } else if (hasSystemdUser() || (DRY && args.systemd)) {
    mechanism = 'systemd';
    const units = systemdUnits(spec);
    writeFile(files.service, units.service);
    writeFile(files.timer, units.timer);
    sh('systemctl', ['--user', 'daemon-reload']);
    sh('systemctl', ['--user', 'enable', '--now', 'job-agent.timer']);
  } else {
    mechanism = 'cron';
    const current = DRY ? '' : (spawnSync('crontab', ['-l'], { encoding: 'utf8' }).stdout ?? '');
    const next = mergeCrontab(current, cronLine(spec));
    step(`crontab: add "${cronLine(spec)}"`);
    if (!DRY) {
      const r = spawnSync('crontab', ['-'], { input: next, encoding: 'utf8' });
      if (r.status !== 0) { console.error(`crontab failed: ${(r.stderr || '').trim()}`); process.exit(1); }
    }
  }
  state.mechanism = mechanism;
  if (agent === 'gemini') writeFile(files.geminiPolicy, geminiPolicy(['trueinterview', 'playwright', 'chrome-devtools'], jobAgentCommands(jobAgent, HOME)));
  if (!DRY) saveState(state);

  const preview = runner.args(runContext(state, join(WORKSPACE, 'runs', '<date>.md')));
  log(`\nScheduled: ${days === 'weekdays' ? 'weekdays' : 'every day'} at ${hhmm(time)} (${mechanism}), with ${runner.label}.`);
  log(`It runs:   ${commandLine(cli, preview)}`);
  log(`Logs and the summary of each run: ${join(WORKSPACE, 'runs')}`);
  if (mechanism === 'systemd') log('A user timer runs while you are signed in; for runs while signed out: loginctl enable-linger $USER');
  if (mechanism === 'Task Scheduler') log('It runs while you are signed in to Windows, and catches up as soon as it can after a missed time.');
  if (mechanism === 'launchd') log('A run missed while the Mac was asleep starts when it wakes.');
  if (OS === 'darwin' && PROTECTED_MAC.some((d) => WORKSPACE.startsWith(d))) log(`Your workspace is in a folder macOS keeps background jobs out of: move it (JOB_AGENT_HOME), or allow ${state.node} under Privacy & Security → Files and Folders.`);
  if (agent === 'gemini') log(`Gemini CLI: ${files.geminiPolicy} lets the TrueInterview and browser tools and the job-agent commands run without asking, in your own sessions too; schedule remove deletes it.`);
  if (agent === 'claude' && !existsSync(join(HOME, '.claude', 'skills', 'job-run', 'SKILL.md'))) log('Claude Code has no job-run skill here (the Job Agent plugin leaves it out, and always stops before Submit). For runs that send applications when your settings say so: job-agent install --agents claude');
  if (agent === 'cursor') log('Cursor CLI: allow the TrueInterview and browser tools in ~/.cursor/cli-config.json, or the run is refused them.');
  log(`Sign in to TrueInterview in ${runner.label} once if you haven't (a run without a window can't open the sign-in page), and add a browser tool for filling forms (docs/browser.md).`);
  log(`\nTry it now:  job-agent schedule run --now     Remove it:  job-agent schedule remove`);
  log('What each run does (find, pick for your approval, apply; who presses Submit; daily cap) follows your settings on https://trueinterview.io/agent/start, or `agent:` in profile/profile.yml without TrueInterview.');
}

// ---------- remove ----------

function remove() {
  const state = readState();
  log(`job-agent schedule remove${DRY ? ' (dry run: nothing is changed)' : ''}\n`);
  if (OS === 'darwin') {
    const uid = process.getuid?.() ?? userInfo().uid;
    sh('launchctl', ['bootout', `gui/${uid}/${LABEL}`]);
    if (existsSync(files.plist)) { step(`remove ${files.plist}`); if (!DRY) rmSync(files.plist); }
  } else if (OS === 'win32') {
    sh('schtasks', ['/Delete', '/TN', TASK_NAME, '/F']);
    if (existsSync(files.taskXml)) { step(`remove ${files.taskXml}`); if (!DRY) rmSync(files.taskXml); }
  } else {
    if (existsSync(files.timer) || state?.mechanism === 'systemd') {
      sh('systemctl', ['--user', 'disable', '--now', 'job-agent.timer']);
      sh('systemctl', ['--user', 'clean', '--what=state', 'job-agent.timer']);
      for (const f of [files.timer, files.service]) if (existsSync(f)) { step(`remove ${f}`); if (!DRY) rmSync(f); }
      sh('systemctl', ['--user', 'daemon-reload']);
    }
    const current = spawnSync('crontab', ['-l'], { encoding: 'utf8' }).stdout ?? '';
    if (current.includes(CRON_MARK)) {
      step('crontab: remove the job-agent line');
      if (!DRY) spawnSync('crontab', ['-'], { input: mergeCrontab(current, null), encoding: 'utf8' });
    }
  }
  if (existsSync(files.geminiPolicy)) { step(`remove ${files.geminiPolicy}`); if (!DRY) rmSync(files.geminiPolicy); }
  if (existsSync(RUN_BIN)) { step(`remove ${RUN_BIN}`); if (!DRY) rmSync(RUN_BIN, { recursive: true }); }
  if (existsSync(STATE_FILE)) { step(`remove ${STATE_FILE}`); if (!DRY) rmSync(STATE_FILE); }
  log('\nRemoved. The logs in runs/ stay in your workspace.');
}

// ---------- status ----------

function registered(state) {
  if (OS === 'darwin') return existsSync(files.plist);
  if (OS === 'win32') return spawnSync('schtasks', ['/Query', '/TN', TASK_NAME], { encoding: 'utf8' }).status === 0;
  if (state?.mechanism === 'systemd') return spawnSync('systemctl', ['--user', 'is-enabled', 'job-agent.timer'], { encoding: 'utf8' }).stdout?.trim() === 'enabled';
  return (spawnSync('crontab', ['-l'], { encoding: 'utf8' }).stdout ?? '').includes(CRON_MARK);
}

function status() {
  const state = readState();
  if (!state) {
    log('No daily run is scheduled here. Set one up: job-agent schedule install --time 9:00');
    return;
  }
  const runner = AGENT_RUNNERS[state.agent];
  log(`Daily run: ${state.days === 'weekdays' ? 'weekdays' : 'every day'} at ${hhmm(state.time)} with ${runner?.label ?? state.agent} (${state.mechanism}).`);
  log(registered(state) ? 'Registered with the OS scheduler.' : `Not registered with the OS scheduler any more: run job-agent schedule install again.`);
  const next = nextRun(state);
  if (next) log(`Next run: ${localDate(next)} ${pad(next.getHours())}:${pad(next.getMinutes())}`);
  if (state.lastRun) {
    const r = state.lastRun;
    log(`Last run: ${localStamp(r.started)} → ${r.exitCode === 0 ? 'finished' : `ended with code ${r.exitCode}${r.timedOut ? ' (time limit)' : ''}`}`);
    if (r.summary && existsSync(r.summary)) log(`Summary:  ${r.summary}`);
    if (r.log) log(`Log:      ${r.log}`);
  } else log('Last run: none yet.');
}

// ---------- run ----------

// An exclusive create, so two starts at the same moment cannot both win. A lock whose run is
// gone (or older than the longest run) is taken over.
function takeLock() {
  mkdirSync(PACK_HOME, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(LOCK_FILE, 'wx');
      writeSync(fd, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
      closeSync(fd);
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let stale = true;
      try {
        const held = JSON.parse(readFileSync(LOCK_FILE, 'utf8'));
        let alive = false;
        try { process.kill(held.pid, 0); alive = true; } catch { /* gone */ }
        stale = !alive || Date.now() - Date.parse(held.started) > 6 * 3600_000;
      } catch { stale = Date.now() - statSync(LOCK_FILE).mtimeMs > 60_000; }
      if (!stale) return false;
      rmSync(LOCK_FILE, { force: true });
    }
  }
  return false;
}

function notify(title, text) {
  const body = String(text ?? '').replace(/[\r\n]+/g, ' ').replace(/["\\]/g, '').slice(0, 180);
  try {
    if (OS === 'darwin') spawnSync('osascript', ['-e', `display notification "${body}" with title "${title}"`], { stdio: 'ignore', timeout: 5000 });
    else if (OS === 'linux') spawnSync('notify-send', [title, body], { stdio: 'ignore', timeout: 5000 });
  } catch { /* a notification is a courtesy */ }
}

function winQuote(s) { return `"${String(s).replace(/"/g, '""')}"`; }

async function run() {
  const state = readState();
  if (!state) { console.error('No daily run is scheduled. Set one up: job-agent schedule install'); process.exit(1); }
  const force = Boolean(args.now);
  const due = isDue(state, new Date(), force);
  if (!due.due) { log(`Not now: ${due.why}.`); return 0; }
  if (!takeLock()) { log('A run is already going.'); return 0; }

  const started = new Date();
  const stamp = `${localDate(started)}-${pad(started.getHours())}${pad(started.getMinutes())}`;
  const runsDir = join(state.workspace, 'runs');
  mkdirSync(runsDir, { recursive: true });
  const logFile = join(runsDir, `${stamp}.log`);
  const summaryFile = join(runsDir, `${stamp}.md`);
  const runner = AGENT_RUNNERS[state.agent];
  const ctx = runContext(state, summaryFile);
  const cliArgs = runner.args(ctx);
  const env = { ...process.env, ...state.env, ...(runner.env?.(ctx) ?? {}), JOB_AGENT_SCHEDULED: '1' };
  if (ctx.launcher) {
    const file = join(RUN_BIN, 'job-agent');
    mkdirSync(RUN_BIN, { recursive: true });
    writeFileSync(file, launcher(state.node, state.jobAgent));
    chmodSync(file, 0o755);
    env.PATH = [RUN_BIN, env.PATH].filter(Boolean).join(delimiter);
  }

  // Record the day first: a run that fails is not retried every hour.
  saveState({ ...state, lastRunDate: localDate(started) });

  const out = openSync(logFile, 'a');
  writeSync(out, `# ${started.toISOString()} ${commandLine(state.cli, cliArgs)}\n\n`);
  const isScript = OS === 'win32' && /\.(cmd|bat)$/i.test(state.cli);
  const child = isScript
    ? spawn('cmd.exe', ['/d', '/s', '/c', `"${[state.cli, ...cliArgs].map(winQuote).join(' ')}"`], { cwd: state.workspace, env, windowsVerbatimArguments: true, windowsHide: true })
    : spawn(state.cli, cliArgs, { cwd: state.workspace, env, windowsHide: true });
  child.stdin?.end();
  let stdout = '';
  child.stdout.on('data', (d) => { stdout += d; writeSync(out, d); });
  child.stderr.on('data', (d) => writeSync(out, d));
  let timedOut = false;
  const limit = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 10_000).unref(); }, state.maxMinutes * 60_000);

  const exitCode = await new Promise((resolve) => {
    child.on('error', (e) => { writeSync(out, `\n${e.message}\n`); resolve(127); });
    child.on('close', (code) => resolve(code ?? 1));
  });
  clearTimeout(limit);
  closeSync(out);

  let summary = runner.summaryFromFile && existsSync(summaryFile) ? readFileSync(summaryFile, 'utf8') : (runner.summary?.(stdout) ?? stdout.trim());
  if (!summary) summary = `The run ended with code ${exitCode}${timedOut ? ' after the time limit' : ''}. See the log: ${logFile}`;
  writeFileSync(summaryFile, `${summary.trim()}\n`);

  const finished = new Date();
  saveState({ ...readState(), lastRunDate: localDate(started), lastRun: { started: started.toISOString(), finished: finished.toISOString(), exitCode, timedOut, log: logFile, summary: summaryFile } });
  rmSync(LOCK_FILE, { force: true });
  notify('Job Agent', exitCode === 0 ? summary.split('\n').find((l) => l.trim()) : `The run ended with code ${exitCode}. Summary: ${summaryFile}`);
  log(summary.trim());
  return exitCode;
}

// ---------- main ----------

if (sub === 'install') install();
else if (sub === 'remove' || sub === 'uninstall') remove();
else if (sub === 'status') status();
else if (sub === 'run') process.exitCode = await run();
else {
  console.error('job-agent schedule install|status|run|remove   (see the top of scripts/schedule.mjs)');
  process.exitCode = 1;
}
