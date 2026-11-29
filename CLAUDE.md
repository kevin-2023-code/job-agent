@AGENTS.md

## Changing job-agent itself (contributors)

The text above is for running a job search. When the task is to change this repository (a skill, a script,
a plugin, the docs), follow this section instead.

- **Sources vs generated files.** Edit `AGENTS.md`, `skills/<name>/SKILL.md`, `scripts/`, `bin/`, `templates/`
  and `distribution/` (`agents.json`, `plugin.source.json`, `PLUGIN_README.md`). Everything under `plugins/`,
  `agents/*.md` and `skills/job-agent/SKILL.md` is generated: never hand-edit it. After any source change run
  `npm run gen:plugins` and commit the regenerated files with it.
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
