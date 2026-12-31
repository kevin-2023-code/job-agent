# job-agent with Gemini CLI

<!-- Generated from distribution/agents.json by scripts/gen-plugins.mjs. -->

Runs when you ask, or every day on your computer (step 4). Applying needs a browser MCP (see docs/browser.md); without one it gets each role ready and you submit it.

**Know before you start.** This setup uses a TrueInterview account, which keeps your résumé, preferences, form answers and applications. Until you change it, the agent submits applications by itself: a match of 60 or more, up to 30 a day. To press Submit yourself or approve each pick first, set it on https://trueinterview.io/agent/start before the first run.

No account? Add `--local` to the install line in step 1: your files stay on your computer, Gemini CLI answers the forms from them and stops before Submit.

## 1. Install the skills and the TrueInterview connection

```bash
npx -y github:kevin-2023-code/job-agent install --agents gemini
```

It copies the skills into this agent's skills folder and registers the TrueInterview MCP server at user level.

## 2. Sign in

Inside Gemini CLI, run `/mcp auth trueinterview`.

Prefer a key, for example on a machine where the browser sign-in doesn't work? Make one for Gemini CLI on https://trueinterview.io/agent/start (shown once; available as that page rolls out). Add this entry inside "mcpServers" in ~/.gemini/settings.json and restart Gemini CLI.

```json
{
  "mcpServers": {
    "trueinterview": {
      "httpUrl": "https://trueinterview.io/api/mcp/key",
      "headers": { "Authorization": "Bearer <your TrueInterview key>" }
    }
  }
}
```

Keep the key out of chats and repositories. A new key for the same agent replaces the old one.

## 3. Run it

Say: `Run my job search now.` The `job-run` skill reads your mode and caps from your TrueInterview account each run.

## 4. Make it daily

```bash
npx -y github:kevin-2023-code/job-agent schedule install --agent gemini --time 9:00
```

Or say "run my job search every day at 9" and Gemini CLI sets it up. It registers one daily run with your computer's own scheduler (launchd on a Mac, a systemd timer or cron on Linux, Task Scheduler on Windows). Each run starts Gemini CLI without a window, allows only the tools a run needs (TrueInterview, a browser, your workspace's files and the job-agent commands), stops after two hours, and leaves its log and summary in `runs/` in your workspace. A run missed while the computer slept catches up later that day; the computer has to be on and you signed in to it. `schedule status` shows it, `schedule run --now` tries it once, `schedule remove` deletes it.

Setting up the daily run also writes a policy file, `~/.gemini/policies/job-agent.toml`, that lets the run use the TrueInterview and browser tools and the job-agent commands without asking, and no other shell command. Removing the schedule removes it.

## 5. Choose how it works

On TrueInterview, set your mode (find and apply / pick for your approval / only the roles you add), who sends, a minimum match score and applications per day. Until you do, it finds the roles and submits the applications itself, at a match of 60 or more, up to 30 a day. The agent reads them at the start of every run, so a change applies from the next run without a new message.

Print this setup any time with `job-agent agent gemini`.
