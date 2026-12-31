import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AGENT_ORDER, AGENT_RUNNERS, CRON_MARK, LABEL, RUN_PROMPT,
  claudeReadRules, codexPlugins, codexServers, cronLine, geminiPolicy, isDue, jobAgentCommands, launchdPlist, launcher, localDate, mergeCrontab, nextRun, isOpencode1, opencodeConfig, opencodePermission,
  parseDays, parseTime, runPrompt, systemdUnits, utf16le, windowsTaskXml,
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

test('a schedule set up after its time starts tomorrow; one set up before it runs today', () => {
  const s = { time: { hour: 9, minute: 40 }, days: 'daily', lastRunDate: null };
  const late = { ...s, installed: at(2026, 12, 8, 10, 10).toISOString() };
  // The hourly cron tick after the install used to start a second run that day.
  assert.equal(isDue(late, at(2026, 12, 8, 10, 40)).due, false);
  assert.equal(localDate(nextRun(late, at(2026, 12, 8, 10, 11))), '2026-12-09');
  assert.equal(isDue(late, at(2026, 12, 9, 9, 40)).due, true);
  const early = { ...s, installed: at(2026, 12, 8, 8, 0).toISOString() };
  assert.equal(isDue(early, at(2026, 12, 8, 11, 40)).due, true);
  assert.equal(isDue(late, at(2026, 12, 8, 10, 40), true).due, true);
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
  // A bare Read, Glob or Grep is the whole disk: a page the run reads could have it fetch a key.
  for (const tool of ['Read', 'Glob', 'Grep', 'Edit', 'Write']) assert.ok(!allowed.includes(tool), `no bare ${tool}`);
  for (const rule of allowed.filter((r) => /^(Glob|Grep|Edit|Write)\(/.test(r))) assert.match(rule, /^\w+\(\.\/\*\*\)$/);
});

test('Claude Code: a run reads its workspace, the pack and the installed skills, and nothing else', () => {
  const rest = ['Read(~/.claude/skills/**)', 'Read(~/.claude/plugins/cache/**)', 'Read(./**)', 'Glob(./**)', 'Grep(./**)'];
  assert.deepEqual(claudeReadRules('/home/a/.job-agent/bin/job-agent.mjs', '/home/a'), ['Read(~/.job-agent/**)', ...rest]);
  // From the root of the disk Claude Code wants two slashes; a home folder that only starts alike is another one.
  assert.deepEqual(claudeReadRules('/opt/job-agent/bin/job-agent.mjs', '/home/a'), ['Read(//opt/job-agent/**)', ...rest]);
  assert.deepEqual(claudeReadRules('/home/ab/pack/bin/job-agent.mjs', '/home/a'), ['Read(//home/ab/pack/**)', ...rest]);
  assert.deepEqual(claudeReadRules('C:\\Users\\Al Bo\\.job-agent\\bin\\job-agent.mjs', 'C:\\Users\\Al Bo'), ['Read(~/.job-agent/**)', ...rest]);
  assert.deepEqual(claudeReadRules('D:\\tools\\job-agent\\bin\\job-agent.mjs', 'C:\\Users\\Al'), ['Read(//d/tools/job-agent/**)', ...rest]);
  // A command file at the root of the disk never makes the whole disk the pack.
  assert.deepEqual(claudeReadRules('/j.mjs', '/home/a'), rest);
});

test('Claude Code: the TrueInterview tools are allowed however the server was added', () => {
  const a = AGENT_RUNNERS.claude.args({ prompt: 'p', jobAgent: '/j.mjs' });
  const allowed = a[a.indexOf('--allowedTools') + 1].split(',');
  // Claude Code puts where a server came from into its tools' names: the plugin's own server
  // and a claude.ai connector were refused on every scheduled run until 0.5.1.
  const plugin = JSON.parse(readFileSync(new URL('../plugins/claude/.claude-plugin/plugin.json', import.meta.url), 'utf8'));
  const [server] = Object.keys(plugin.mcpServers);
  assert.ok(allowed.includes(`mcp__plugin_${plugin.name}_${server}`));
  assert.ok(allowed.includes('mcp__claude_ai_TrueInterview'));
  assert.ok(allowed.includes('mcp__plugin_playwright_playwright'));
  // An allow rule with a wildcard in the server part is ignored, so there must be none.
  for (const rule of allowed.filter((r) => r.startsWith('mcp__'))) assert.doesNotMatch(rule, /\*/);
});

test('the job-agent command is allowed in each way an agent writes it', () => {
  assert.deepEqual(jobAgentCommands('/home/a/.job-agent/bin/job-agent.mjs', '/home/a'), [
    'job-agent', 'node /home/a/.job-agent/bin/job-agent.mjs', 'node "/home/a/.job-agent/bin/job-agent.mjs"', 'node ~/.job-agent/bin/job-agent.mjs',
  ]);
  // Outside the home folder there is no ~ form, and a folder that only starts like it is not it.
  assert.deepEqual(jobAgentCommands('/home/ab/j.mjs', '/home/a'), ['job-agent', 'node /home/ab/j.mjs', 'node "/home/ab/j.mjs"']);
  const win = jobAgentCommands('C:\\Users\\Al Bo\\.job-agent\\bin\\job-agent.mjs', 'C:\\Users\\Al Bo');
  assert.ok(win.includes('node "C:\\Users\\Al Bo\\.job-agent\\bin\\job-agent.mjs"'));
  assert.ok(win.includes('node "C:/Users/Al Bo/.job-agent/bin/job-agent.mjs"'));
  assert.ok(win.includes('node ~/.job-agent/bin/job-agent.mjs'));
});

test('the prompt names the command that saves the résumé, as it is allowed', () => {
  const jobAgent = '/home/a/.job-agent/bin/job-agent.mjs';
  for (const named of [true, false]) {
    assert.ok(runPrompt(jobAgent, named).startsWith(RUN_PROMPT));
    assert.ok(jobAgentCommands(jobAgent, '/home/a').some((c) => runPrompt(jobAgent, named).includes(` ${c} download '`)));
  }
  assert.match(runPrompt('/Users/Al Bo/j.mjs'), /node "\/Users\/Al Bo\/j\.mjs" download/);
  // Typed into a shell on every OS: plain letters only.
  assert.match(runPrompt(jobAgent, true), /^[\x20-\x7e]+$/);
});

test('Copilot CLI: only the job-agent command is allowed in the shell where it has a name of its own', () => {
  const shell = (a) => a.filter((x) => x.startsWith('shell('));
  assert.deepEqual(shell(AGENT_RUNNERS.copilot.args({ prompt: 'p', launcher: true })), ['shell(job-agent:*)']);
  // Windows has no launcher, and Copilot matches a rule to the command's name alone.
  assert.deepEqual(shell(AGENT_RUNNERS.copilot.args({ prompt: 'p' })), ['shell(node:*)']);
});

test('the launcher starts job-agent with the arguments as they were typed', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), "job-agent it's "));
  const script = join(dir, 'echo.mjs');
  writeFileSync(script, 'console.log(JSON.stringify(process.argv.slice(2)))');
  writeFileSync(join(dir, 'job-agent'), launcher(process.execPath, script), { mode: 0o755 });
  const typed = ['download', 'https://x.supabase.co/a.pdf?token=t&download=Ana Diaz.pdf', '$HOME'];
  const r = spawnSync(join(dir, 'job-agent'), typed, { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(r.stdout), typed);
});

test('Codex: approves tool calls only for the TrueInterview and browser servers it has configured', () => {
  assert.deepEqual(codexServers('model = "x"\n[mcp_servers.trueinterview]\nurl = "u"\n[mcp_servers."playwright"]\ncommand = "npx"\n[mcp_servers.github]\n'), ['trueinterview', 'playwright', 'github']);
  const a = AGENT_RUNNERS.codex.args({ prompt: 'p', workspace: '/w', summaryFile: '/s.md', servers: ['trueinterview', 'github'] }).join(' ');
  assert.match(a, /mcp_servers\.trueinterview\.default_tools_approval_mode="approve"/);
  assert.doesNotMatch(a, /mcp_servers\.github/);
  assert.doesNotMatch(a, /mcp_servers\.playwright/, 'a server not configured gets no override');
  assert.match(a, /-s workspace-write/);
});

test('Codex: the Job Agent plugin brings its server under the plugin id, so the approval goes there', () => {
  const toml = 'model = "x"\n[plugins."job-agent@job-agent"]\nenabled = true\n\n[plugins."other@market"]\nenabled = true\n[plugins."job-agent@job-agent".mcp_servers.trueinterview]\nenabled = true\n';
  assert.deepEqual(codexPlugins(toml), ['job-agent@job-agent', 'other@market']);
  assert.deepEqual(codexPlugins('[mcp_servers.trueinterview]\n'), []);
  const a = AGENT_RUNNERS.codex.args({ prompt: 'p', workspace: '/w', summaryFile: '/s.md', servers: [], plugins: codexPlugins(toml) });
  // Bare id: Codex splits the key on every dot and would keep quotes as part of the name.
  assert.ok(a.includes('plugins.job-agent@job-agent.mcp_servers.trueinterview.default_tools_approval_mode="approve"'));
  assert.doesNotMatch(a.join(' '), /other@market/);
});

test('Gemini policy allows the named servers; OpenCode refuses questions and narrows the shell', () => {
  const policy = geminiPolicy(['trueinterview', 'playwright']);
  assert.equal((policy.match(/\[\[rule\]\]/g) ?? []).length, 2);
  assert.match(policy, /mcpName = "trueinterview"\ntoolName = "\*"\ndecision = "allow"/);
  // Gemini CLI drops the whole file when one rule has no toolName.
  for (const rule of geminiPolicy(['trueinterview', 'playwright'], ['node /j.mjs']).split('[[rule]]').slice(1)) assert.match(rule, /^toolName = /m);
  // The job-agent commands too (a headless Gemini run refuses every other shell command).
  const withShell = geminiPolicy(['trueinterview'], ['node /j.mjs', 'node "C:\\j.mjs"']);
  assert.match(withShell, /toolName = "run_shell_command"\ncommandPrefix = \["node \/j\.mjs", "node \\"C:\\\\j\.mjs\\""\]\ndecision = "allow"/);
  const perm = JSON.parse(opencodePermission('/home/a/.job-agent/bin/job-agent.mjs'));
  assert.equal(perm.question, 'deny');
  assert.equal(perm.bash['*'], 'deny');
  assert.equal(perm.bash['node /home/a/.job-agent/bin/job-agent.mjs *'], 'allow');
});

// OpenCode 2.x ignores OPENCODE_PERMISSION and allows everything by default.
test('an OpenCode 2.x run brings rules that refuse everything a run does not need', () => {
  for (const v of ['1.4.2', 'v1.14.0', 'opencode 0.9.1']) assert.equal(isOpencode1(v), true, v);
  for (const v of ['2.6.7', 'opencode v2.0.1', '2.1.0', '12.1.0', '', undefined]) assert.equal(isOpencode1(v), false, String(v));
  const jobAgent = '/home/a/.job-agent/bin/job-agent.mjs';
  const ctx = { prompt: 'go', jobAgent, home: '/home/a' };
  const { args, env } = AGENT_RUNNERS.opencode;
  assert.deepEqual(args({ ...ctx, version: '1.4.2' }), ['run', 'go']);
  assert.deepEqual(env({ ...ctx, version: '1.4.2' }), { OPENCODE_PERMISSION: opencodePermission(jobAgent, '/home/a') });
  for (const version of ['2.6.7', '']) {
    assert.deepEqual(args({ ...ctx, version }), ['run', '--standalone', 'go']);
    assert.deepEqual(env({ ...ctx, version }), { OPENCODE_CONFIG_CONTENT: opencodeConfig(jobAgent, '/home/a') });
  }
  // As its docs match: whole value, * is anything, a trailing " *" is optional, the last match wins.
  const { permissions } = JSON.parse(opencodeConfig(jobAgent, '/home/a'));
  const matches = (value, pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*').replace(/ \.\*$/, '( .*)?')}$`, 's').test(value);
  const effect = (action, resource) => permissions.filter((r) => matches(action, r.action) && matches(resource, r.resource)).at(-1)?.effect;
  for (const [action, resource] of [
    ['shell', `node ${jobAgent} list`], ['shell', 'job-agent list'], ['shell', 'node ~/.job-agent/bin/job-agent.mjs scan'],
    ['external_directory', '/home/a/.job-agent/bin/*'], ['trueinterview_get_shortlist', '*'], ['playwright_browser_file_upload', '*'],
    ['execute', '*'], ['read', 'runs/today.md'], ['edit', 'runs/today.md'], ['skill', 'job-run'],
  ]) assert.equal(effect(action, resource), 'allow', `${action} ${resource}`);
  for (const [action, resource] of [
    ['shell', 'rm -rf ~'], ['shell', 'node -e 1'], ['shell', 'curl https://x.test'], ['subagent', 'explore'], ['question', '*'],
    ['read', '.env'], ['read', 'app/.env.local'], ['external_directory', '/home/a/.ssh/*'], ['edit', jobAgent], ['github_create_issue', '*'],
  ]) assert.equal(effect(action, resource), 'deny', `${action} ${resource}`);
});

test('the run prompt works with the skills installed and with only the MCP connected', () => {
  assert.match(RUN_PROMPT, /job-run skill/);
  assert.match(RUN_PROMPT, /get_shortlist and follow its how_to_work/);
});
