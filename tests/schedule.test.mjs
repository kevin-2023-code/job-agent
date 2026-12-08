import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_ORDER, AGENT_RUNNERS, CRON_MARK, LABEL, RUN_PROMPT,
  codexServers, cronLine, geminiPolicy, isDue, launchdPlist, localDate, mergeCrontab, nextRun, opencodePermission,
  parseDays, parseTime, systemdUnits, utf16le, windowsTaskXml,
} from '../scripts/lib/schedule.mjs';

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi);
const spec = { node: '/usr/bin/node', jobAgent: '/home/a/.job-agent/bin/job-agent.mjs', time: { hour: 9, minute: 5 }, days: 'daily', env: { PATH: '/usr/bin:/bin', JOB_AGENT_HOME: '/home/a/job-agent' } };

test('parseTime reads 24-hour and am/pm times, and refuses the rest', () => {
  assert.deepEqual(parseTime('9:30'), { hour: 9, minute: 30 });
  assert.deepEqual(parseTime('09:00'), { hour: 9, minute: 0 });
  assert.deepEqual(parseTime('6pm'), { hour: 18, minute: 0 });
  assert.deepEqual(parseTime('12am'), { hour: 0, minute: 0 });
  assert.deepEqual(parseTime('12:15pm'), { hour: 12, minute: 15 });
  for (const bad of ['25:00', '9:75', 'noon', '13pm', '']) assert.throws(() => parseTime(bad));
});

test('parseDays', () => {
  assert.equal(parseDays(undefined), 'daily');
  assert.equal(parseDays('Weekdays'), 'weekdays');
  assert.throws(() => parseDays('mondays'));
});

test('isDue: once a day, not before the time, weekdays only when asked', () => {
  const s = { time: { hour: 9, minute: 0 }, days: 'daily', lastRunDate: null };
  assert.equal(isDue(s, at(2026, 12, 8, 8, 59)).due, false);
  assert.equal(isDue(s, at(2026, 12, 8, 9, 0)).due, true);
  // A missed morning is caught up later the same day.
  assert.equal(isDue(s, at(2026, 12, 8, 22, 0)).due, true);
  assert.equal(isDue({ ...s, lastRunDate: '2026-12-08' }, at(2026, 12, 8, 22, 0)).due, false);
  assert.equal(isDue({ ...s, lastRunDate: '2026-12-07' }, at(2026, 12, 8, 9, 30)).due, true);
  // 2026-12-12 is a Saturday.
  assert.equal(isDue({ ...s, days: 'weekdays' }, at(2026, 12, 12, 10, 0)).due, false);
  assert.equal(isDue({ ...s, lastRunDate: '2026-12-08' }, at(2026, 12, 8, 10, 0), true).due, true);
});

test('nextRun skips today once it ran, and weekends for weekdays', () => {
  const s = { time: { hour: 9, minute: 0 }, days: 'weekdays', lastRunDate: '2026-12-11' };
  // Friday 2026-12-11 already ran: next is Monday the 14th.
  assert.equal(localDate(nextRun(s, at(2026, 12, 11, 12, 0))), '2026-12-14');
  const daily = { time: { hour: 9, minute: 0 }, days: 'daily', lastRunDate: null };
  const n = nextRun(daily, at(2026, 12, 8, 7, 0));
  assert.equal(n.getHours(), 9);
  assert.equal(localDate(n), '2026-12-08');
});

test('launchd plist runs node with the absolute paths and the captured PATH', () => {
  const plist = launchdPlist({ ...spec, logFile: '/home/a/.job-agent/schedule-launchd.log' });
  assert.match(plist, new RegExp(`<string>${LABEL}</string>`));
  assert.match(plist, /<string>\/usr\/bin\/node<\/string>\s*<string>\/home\/a\/\.job-agent\/bin\/job-agent\.mjs<\/string>\s*<string>schedule<\/string>\s*<string>run<\/string>/);
  assert.match(plist, /<key>PATH<\/key>\s*<string>\/usr\/bin:\/bin<\/string>/);
  assert.match(plist, /<key>Hour<\/key>\s*<integer>9<\/integer>\s*<key>Minute<\/key>\s*<integer>5<\/integer>/);
  assert.doesNotMatch(plist, /Weekday/);
  assert.equal((launchdPlist({ ...spec, days: 'weekdays', logFile: 'x' }).match(/<key>Weekday<\/key>/g) ?? []).length, 5);
});

test('systemd timer is persistent and the service is a one-shot with a time limit', () => {
  const { service, timer } = systemdUnits(spec);
  assert.match(timer, /OnCalendar=\*-\*-\* 09:05:00/);
  assert.match(timer, /Persistent=true/);
  assert.match(service, /Type=oneshot/);
  assert.match(service, /ExecStart="\/usr\/bin\/node" "\/home\/a\/\.job-agent\/bin\/job-agent\.mjs" schedule run/);
  assert.match(service, /Environment="PATH=\/usr\/bin:\/bin"/);
  assert.match(systemdUnits({ ...spec, days: 'weekdays' }).timer, /OnCalendar=Mon\.\.Fri 09:05:00/);
});

test('cron ticks hourly from the chosen time, and the crontab merge keeps other lines', () => {
  const line = cronLine(spec);
  assert.match(line, /^5 9-23 \* \* \* /);
  assert.ok(line.endsWith(CRON_MARK));
  assert.match(cronLine({ ...spec, time: { hour: 23, minute: 0 }, days: 'weekdays' }), /^0 23 \* \* 1-5 /);
  const merged = mergeCrontab(`0 1 * * * backup\n${line}\n`, line);
  assert.equal(merged.split('\n').filter((l) => l.includes(CRON_MARK)).length, 1);
  assert.match(merged, /backup/);
  assert.equal(mergeCrontab(`${line}\n`, null), '');
});

test('Windows task: signed-in user only, catches up, no overlap, hidden PowerShell', () => {
  const xml = windowsTaskXml({ ...spec, node: 'C:\\Program Files\\nodejs\\node.exe', jobAgent: "C:\\Users\\O'Neil\\.job-agent\\bin\\job-agent.mjs", user: 'PC\\oneil' });
  assert.match(xml, /<LogonType>InteractiveToken<\/LogonType>/);
  assert.match(xml, /<StartWhenAvailable>true<\/StartWhenAvailable>/);
  assert.match(xml, /<MultipleInstancesPolicy>IgnoreNew<\/MultipleInstancesPolicy>/);
  assert.match(xml, /<StartBoundary>2026-01-01T09:05:00<\/StartBoundary>/);
  assert.match(xml, /-WindowStyle Hidden/);
  // A single quote in a path is doubled for PowerShell.
  assert.match(xml, /O''Neil/);
  const bytes = utf16le(xml);
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xfe);
});

test('every runner starts one prompt headless, without a switch that approves everything', () => {
  for (const id of AGENT_ORDER) {
    const runner = AGENT_RUNNERS[id];
    assert.ok(runner, id);
    const a = runner.args({ prompt: RUN_PROMPT, workspace: '/w', jobAgent: '/j.mjs', summaryFile: '/w/runs/x.md', servers: ['trueinterview', 'playwright', 'github'] });
    assert.ok(a.includes(RUN_PROMPT), `${id} passes the prompt`);
    const joined = a.join(' ');
    for (const flag of ['--dangerously-skip-permissions', '--yolo', '--full-auto', '--always-approve', '--allow-all-tools', '--allow-all', '--force', '--auto', 'bypassPermissions', 'danger-full-access', 'approval_policy="never"']) {
      assert.ok(!joined.includes(flag), `${id} must not pass ${flag}`);
    }
  }
});

test('the run prompt says a scheduled run never schedules and never waits', () => {
  assert.match(RUN_PROMPT, /creates no schedule/);
  assert.match(RUN_PROMPT, /never wait/);
});

test('Claude Code: refuses what the allow list does not name, and names only what a run needs', () => {
  const a = AGENT_RUNNERS.claude.args({ prompt: 'p', jobAgent: '/j.mjs' });
  assert.equal(a[a.indexOf('--permission-mode') + 1], 'dontAsk');
  const allowed = a[a.indexOf('--allowedTools') + 1].split(',');
  assert.ok(allowed.includes('mcp__trueinterview'));
  assert.ok(allowed.includes('mcp__playwright'));
  assert.ok(allowed.includes('Bash(node /j.mjs *)'));
  assert.ok(!allowed.includes('Bash'), 'no bare Bash');
});

test('Codex: approves tool calls only for the TrueInterview and browser servers it has configured', () => {
  assert.deepEqual(codexServers('model = "x"\n[mcp_servers.trueinterview]\nurl = "u"\n[mcp_servers."playwright"]\ncommand = "npx"\n[mcp_servers.github]\n'), ['trueinterview', 'playwright', 'github']);
  const a = AGENT_RUNNERS.codex.args({ prompt: 'p', workspace: '/w', summaryFile: '/s.md', servers: ['trueinterview', 'github'] }).join(' ');
  assert.match(a, /mcp_servers\.trueinterview\.default_tools_approval_mode="approve"/);
  assert.doesNotMatch(a, /mcp_servers\.github/);
  assert.doesNotMatch(a, /mcp_servers\.playwright/, 'a server not configured gets no override');
  assert.match(a, /-s workspace-write/);
});

test('Gemini policy allows the named servers; OpenCode refuses questions and narrows the shell', () => {
  const policy = geminiPolicy(['trueinterview', 'playwright']);
  assert.equal((policy.match(/\[\[rule\]\]/g) ?? []).length, 2);
  assert.match(policy, /mcpName = "trueinterview"\ndecision = "allow"/);
  const perm = JSON.parse(opencodePermission('/home/a/.job-agent/bin/job-agent.mjs'));
  assert.equal(perm.question, 'deny');
  assert.equal(perm.bash['*'], 'deny');
  assert.equal(perm.bash['node /home/a/.job-agent/bin/job-agent.mjs *'], 'allow');
  assert.deepEqual(AGENT_RUNNERS.opencode.env({ jobAgent: '/j.mjs' }).OPENCODE_PERMISSION, opencodePermission('/j.mjs'));
});

test('the run prompt works with the skills installed and with only the MCP connected', () => {
  assert.match(RUN_PROMPT, /job-run skill/);
  assert.match(RUN_PROMPT, /get_shortlist and follow its how_to_work/);
});
