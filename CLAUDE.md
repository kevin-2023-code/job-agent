@AGENTS.md

## Changing job-agent itself (contributors)

The text above is for running a job search. When the task is to change this repository (a skill, a script,
a plugin, the docs), follow this section instead.

- **Sources vs generated files.** Edit `AGENTS.md`, `skills/<name>/SKILL.md`, `scripts/`, `bin/`, `templates/`
  and `distribution/` (`agents.json`, `plugin.source.json`, `PLUGIN_README.md`). Everything under `plugins/`,
  `agents/*.md` and `skills/job-agent/SKILL.md` is generated: never hand-edit it. After any source change run
  `npm run gen:plugins` and commit the regenerated files with it.
- **Mark what only a local install can do.** The TrueInterview server serves `AGENTS.md` and the skills
  as its playbooks, to agents that have the MCP tools and often no files or shell. Its generator removes a
  `## Local` section and anything between `<!--local-->` and `<!--/local-->` (files and the command line) or
  `<!--install-->` and `<!--/install-->` (what an installed Job Agent does that the server's playbook does not, such
  as filling a form the candidate will submit), and fails on a `job-agent`
  command or a workspace path left outside them. Wrap such a clause or block in the markers (never start a
  line with an inline one), and write the sentence so it reads whole with and without it.
- **Tool names are the server's.** `tests/tools.test.mjs` lists the TrueInterview tools; a skill or
  reference that names another fails the suite.
- **Test before every push:** `npm test` (unit tests in `tests/`, then `gen-plugins --check`, which fails if a
  generated file is stale). CI runs the same.
- **Releases:** bump `version` in both `package.json` and `distribution/plugin.source.json`, regenerate, then
  follow `docs/publishing.md`.
- **No dependencies** unless there is no way around it; the CLI runs on plain Node 18+.
- **This repository is public.** Never commit a candidate's data (`profile/`, `knowledge/`, `data/`, `reports/`,
  `output/`, `portals.yml` are gitignored for that reason), keys or tokens, local machine paths, or notes
  about the maintainers. Examples go in `examples/` with made-up people.
- **Rules that don't bend apply to code too.** A change must not let an agent invent candidate facts, type
  passwords, solve CAPTCHAs, infer self-identification answers, or send a message to an employer. Who submits
  an application stays the candidate's `apply_by` setting.
- Committed text is English; `README.zh-CN.md` mirrors `README.md`.
