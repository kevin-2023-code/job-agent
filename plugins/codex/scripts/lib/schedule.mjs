// The daily run, installed in the operating system's own scheduler: launchd on macOS, a
// systemd user timer (or crontab) on Linux, Task Scheduler on Windows. Pure functions only:
// what to write and what to run. scripts/schedule.mjs does the writing.
//
// One design for every OS (the same as the other open-source schedulers for agent CLIs):
// - The OS starts `node <job-agent> schedule run`, never the agent directly, with the
//   absolute paths and PATH captured at install time: schedulers start jobs with a bare
//   PATH, so `claude` or `codex` is not found otherwise.
// - The runner keeps its own once-a-day record, so a missed run (machine asleep or off)
//   can be caught up later the same day: launchd and Task Scheduler start a missed job
//   when the machine wakes, systemd's Persistent=true does at the next boot or login, and
//   cron gets hourly ticks from the chosen time to the end of the day.
// - A lock stops two runs overlapping, a time limit stops a run that hangs, and every run
//   leaves a log and the agent's summary in the workspace's runs/ folder.
// - The agent runs headless with only the tools a job-search run needs allowed, not with a
//   switch that approves everything.

export const LABEL = 'io.trueinterview.job-agent';
export const TASK_NAME = 'TrueInterview Job Agent';
export const CRON_MARK = '# job-agent daily run';

// Works with the skills installed (job-run) and with only the TrueInterview MCP connected
// (get_shortlist answers with the run procedure in how_to_work).
export const RUN_PROMPT =
  "Run my job search now: follow the job-run skill, or, without it, call TrueInterview's get_shortlist and follow its how_to_work. This run was started by my daily schedule: it creates no schedule, nobody is watching, so never wait for an answer. Record anything that needs me as could-not-apply with its kind, and go on to the next role. End with the short summary.";

// ---------- time and days ----------

/** "9:30", "09:30", "9:30am", "9pm", "21:00" → { hour, minute }. */
export function parseTime(text) {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(String(text ?? ''));
  if (!m) throw new Error(`Not a time: ${text} (use 9:00, 09:30 or 6pm)`);
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const ampm = m[3]?.toLowerCase();
  if (ampm) {
    if (hour < 1 || hour > 12) throw new Error(`Not a time: ${text}`);
    if (ampm === 'pm' && hour !== 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
  }
  if (hour > 23 || minute > 59) throw new Error(`Not a time: ${text}`);
  return { hour, minute };
}

export const pad = (n) => String(n).padStart(2, '0');
export const hhmm = ({ hour, minute }) => `${pad(hour)}:${pad(minute)}`;

/** "daily" (default) or "weekdays". */
export function parseDays(text) {
  const d = String(text ?? 'daily').toLowerCase();
  if (['daily', 'every day', 'everyday', 'all'].includes(d)) return 'daily';
  if (['weekdays', 'mon-fri', 'workdays'].includes(d)) return 'weekdays';
  throw new Error(`--days takes daily or weekdays, not ${text}`);
}

/** The local date, yyyy-mm-dd. */
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Should this tick start a run? Once a day, on the chosen days, not before the chosen time.
 * `force` (schedule run --now) skips every check.
 */
export function isDue({ time, days = 'daily', lastRunDate }, now = new Date(), force = false) {
  if (force) return { due: true, why: 'started by hand' };
  const today = localDate(now);
  if (lastRunDate === today) return { due: false, why: `already ran today (${today})` };
  if (days === 'weekdays' && (now.getDay() === 0 || now.getDay() === 6)) return { due: false, why: 'not a weekday' };
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < time.hour * 60 + time.minute) return { due: false, why: `before ${hhmm(time)}` };
  return { due: true, why: 'due' };
}

/** A moment as local "yyyy-mm-dd hh:mm", for people. */
export function localStamp(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : `${localDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** When the next run starts, for `schedule status`. */
export function nextRun({ time, days = 'daily', lastRunDate }, now = new Date()) {
  for (let add = 0; add < 8; add++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add, time.hour, time.minute);
    if (days === 'weekdays' && (d.getDay() === 0 || d.getDay() === 6)) continue;
    if (add === 0 && lastRunDate === localDate(now)) continue;
    // Missed today and not yet run: the next tick catches it up.
    if (add === 0 && d < now) return now;
    return d;
  }
  return null;
}

// ---------- agents ----------
//
// Each agent CLI that can run headless: how to call it, and which tools a run may use
// without asking. A run needs the TrueInterview tools, a browser tool to fill forms
// (Playwright MCP; Claude in Chrome where it is loaded), file reads and writes inside the
// workspace, and the job-agent command line. Nothing else is pre-approved: a tool outside
// the list is refused, and the run records the role as could-not-apply instead of waiting.
// The agent must be signed in to TrueInterview once interactively: a headless run cannot
// open a browser for a sign-in, and uses the stored token.

const shellWord = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);

/** The browser MCP servers a run may use when the agent has them configured. */
export const BROWSER_SERVERS = ['playwright', 'claude-in-chrome', 'chrome-devtools'];

/** MCP server names in a Codex config.toml (`[mcp_servers.<name>]`). */
export function codexServers(toml) {
  const names = new Set();
  for (const m of String(toml ?? '').matchAll(/^\s*\[mcp_servers\.(?:"([^"]+)"|([\w-]+))\]/gm)) names.add(m[1] ?? m[2]);
  return [...names];
}

/** Gemini CLI policy (Policy Engine TOML): the run's MCP servers allowed without asking. */
export function geminiPolicy(servers) {
  return [
    '# Written by `job-agent schedule install`; `job-agent schedule remove` deletes it.',
    '# It lets the daily job-search run use these MCP servers without asking.',
    '',
    ...servers.flatMap((name) => ['[[rule]]', `mcpName = "${name}"`, 'decision = "allow"', 'priority = 100', '']),
  ].join('\n');
}

/** OpenCode permissions for the run (OPENCODE_PERMISSION): no questions, a narrow shell. */
export function opencodePermission(jobAgent) {
  return JSON.stringify({
    question: 'deny',
    edit: 'allow',
    webfetch: 'allow',
    bash: { '*': 'deny', [`node ${jobAgent} *`]: 'allow', 'job-agent *': 'allow' },
  });
}

export const AGENT_RUNNERS = {
  claude: {
    label: 'Claude Code',
    bin: 'claude',
    // -p runs one prompt and exits; dontAsk refuses whatever the allow list doesn't name,
    // instead of waiting for an answer nobody gives. JSON output carries the final message.
    args({ prompt, jobAgent }) {
      const allowed = [
        'mcp__trueinterview', ...BROWSER_SERVERS.map((s) => `mcp__${s}`),
        'Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch',
        'Edit(./**)', 'Write(./**)',
        `Bash(node ${jobAgent} *)`, 'Bash(job-agent *)',
      ];
      return ['-p', prompt, '--permission-mode', 'dontAsk', '--allowedTools', allowed.join(','), '--output-format', 'json'];
    },
    summary: (stdout) => {
      try { return JSON.parse(stdout).result ?? null; } catch { return null; }
    },
  },
  codex: {
    label: 'Codex',
    bin: 'codex',
    // exec runs one prompt and turns down every approval request; the sandbox keeps writes in
    // the workspace (with network on, for job-agent scan and check), and only the TrueInterview
    // and browser servers configured here get their tool calls approved.
    args({ prompt, workspace, summaryFile, servers = [] }) {
      const approve = servers.filter((s) => s === 'trueinterview' || BROWSER_SERVERS.includes(s))
        .flatMap((s) => ['-c', `mcp_servers.${s}.default_tools_approval_mode="approve"`]);
      return ['exec', '--skip-git-repo-check', '-C', workspace, '-s', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true', ...approve, '--output-last-message', summaryFile, prompt];
    },
    summaryFromFile: true,
  },
  gemini: {
    label: 'Gemini CLI',
    bin: 'gemini',
    // Only these servers load; the policy file job-agent writes allows their tools.
    args({ prompt }) {
      return ['-p', prompt, '-o', 'json', '--allowed-mcp-server-names', ['trueinterview', ...BROWSER_SERVERS].join(','), '--skip-trust'];
    },
    summary: (stdout) => {
      try { return JSON.parse(stdout).response ?? null; } catch { return null; }
    },
  },
  copilot: {
    label: 'GitHub Copilot CLI',
    bin: 'copilot',
    args({ prompt }) {
      return ['-p', prompt, '-s', '--no-ask-user',
        '--allow-tool', 'trueinterview', ...BROWSER_SERVERS.flatMap((s) => ['--allow-tool', s]),
        '--allow-tool', 'write', '--allow-tool', 'shell(node:*)', '--allow-tool', 'shell(job-agent:*)'];
    },
  },
  opencode: {
    label: 'OpenCode',
    bin: 'opencode',
    // Without --auto every permission prompt is turned down; OPENCODE_PERMISSION narrows the
    // rest (OpenCode's default allows everything).
    args({ prompt }) {
      return ['run', prompt];
    },
    env: ({ jobAgent }) => ({ OPENCODE_PERMISSION: opencodePermission(jobAgent) }),
  },
  cursor: {
    label: 'Cursor CLI',
    bin: 'cursor-agent',
    // Tool permissions come from ~/.cursor/cli-config.json; --approve-mcps lets the
    // configured MCP servers load in a headless run.
    args({ prompt }) {
      return ['-p', prompt, '--output-format', 'text', '--approve-mcps', '--trust'];
    },
  },
};

export const AGENT_ORDER = ['claude', 'codex', 'gemini', 'copilot', 'opencode', 'cursor'];

/** The command line the runner starts, for printing. */
export function commandLine(bin, args) {
  return [bin, ...args].map(shellWord).join(' ');
}

// ---------- operating systems ----------

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** macOS: a LaunchAgent. launchd starts a calendar job that was missed while asleep at wake. */
export function launchdPlist({ node, jobAgent, time, days, env, logFile }) {
  const intervals = (days === 'weekdays' ? [1, 2, 3, 4, 5] : [null])
    .map((wd) => `\t\t<dict>\n${wd ? `\t\t\t<key>Weekday</key>\n\t\t\t<integer>${wd}</integer>\n` : ''}\t\t\t<key>Hour</key>\n\t\t\t<integer>${time.hour}</integer>\n\t\t\t<key>Minute</key>\n\t\t\t<integer>${time.minute}</integer>\n\t\t</dict>`)
    .join('\n');
  const envXml = Object.entries(env).map(([k, v]) => `\t\t<key>${xml(k)}</key>\n\t\t<string>${xml(v)}</string>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>${LABEL}</string>
	<key>ProgramArguments</key>
	<array>
		<string>${xml(node)}</string>
		<string>${xml(jobAgent)}</string>
		<string>schedule</string>
		<string>run</string>
	</array>
	<key>EnvironmentVariables</key>
	<dict>
${envXml}
	</dict>
	<key>StartCalendarInterval</key>
	<array>
${intervals}
	</array>
	<key>RunAtLoad</key>
	<false/>
	<key>ProcessType</key>
	<string>Background</string>
	<key>StandardOutPath</key>
	<string>${xml(logFile)}</string>
	<key>StandardErrorPath</key>
	<string>${xml(logFile)}</string>
</dict>
</plist>
`;
}

/** Linux: a systemd user service and timer. Persistent=true runs a missed start at the next boot or login. */
export function systemdUnits({ node, jobAgent, time, days, env }) {
  const q = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const envLines = Object.entries(env).map(([k, v]) => `Environment=${q(`${k}=${v}`)}`).join('\n');
  const service = `[Unit]
Description=TrueInterview Job Agent: daily job-search run

[Service]
Type=oneshot
${envLines}
ExecStart=${q(node)} ${q(jobAgent)} schedule run
TimeoutStartSec=3h
`;
  const timer = `[Unit]
Description=TrueInterview Job Agent: daily job-search run

[Timer]
OnCalendar=${days === 'weekdays' ? 'Mon..Fri' : '*-*-*'} ${hhmm(time)}:00
Persistent=true

[Install]
WantedBy=timers.target
`;
  return { service, timer };
}

/** Linux without systemd: a crontab line with hourly ticks from the chosen time to 23:00; the runner starts once a day. */
export function cronLine({ node, jobAgent, time, days, env }) {
  const hours = time.hour === 23 ? '23' : `${time.hour}-23`;
  const envPart = Object.entries(env).map(([k, v]) => `${k}=${shellWord(v)}`).join(' ');
  return `${time.minute} ${hours} * * ${days === 'weekdays' ? '1-5' : '*'} ${envPart} ${shellWord(node)} ${shellWord(jobAgent)} schedule run >/dev/null 2>&1 ${CRON_MARK}`;
}

/** Replace any earlier job-agent line in a crontab with this one (or remove it when line is null). */
export function mergeCrontab(existing, line) {
  const kept = String(existing ?? '').split('\n').filter((l) => l.trim() && !l.includes(CRON_MARK));
  if (line) kept.push(line);
  return kept.length ? `${kept.join('\n')}\n` : '';
}

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

/**
 * Windows: a Task Scheduler task, only while the candidate is signed in (so the agent can
 * use their browser and stored sign-ins), started as soon as possible after a missed time,
 * through a hidden PowerShell window.
 */
export function windowsTaskXml({ node, jobAgent, time, days, env, user }) {
  const start = `2026-01-01T${hhmm(time)}:00`;
  const trigger = days === 'weekdays'
    ? `<CalendarTrigger><StartBoundary>${start}</StartBoundary><Enabled>true</Enabled><ScheduleByWeek><WeeksInterval>1</WeeksInterval><DaysOfWeek><Monday /><Tuesday /><Wednesday /><Thursday /><Friday /></DaysOfWeek></ScheduleByWeek></CalendarTrigger>`
    : `<CalendarTrigger><StartBoundary>${start}</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>`;
  const setEnv = Object.entries(env).map(([k, v]) => `$env:${k}=${psQuote(v)}; `).join('');
  const command = `${setEnv}& ${psQuote(node)} ${psQuote(jobAgent)} schedule run`;
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>TrueInterview Job Agent: daily job-search run</Description>
  </RegistrationInfo>
  <Triggers>
    ${trigger}
  </Triggers>
  <Principals>
    <Principal id="Author">
      ${user ? `<UserId>${xml(user)}</UserId>\n      ` : ''}<LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable>
    <ExecutionTimeLimit>PT3H</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>powershell.exe</Command>
      <Arguments>${xml(`-NoProfile -NonInteractive -WindowStyle Hidden -Command "${command.replace(/"/g, '\\"')}"`)}</Arguments>
    </Exec>
  </Actions>
</Task>
`;
}

/** UTF-16LE with a byte-order mark: what schtasks /XML reads reliably. */
export function utf16le(text) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}
