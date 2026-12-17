# career-ops upstream ledger

job-agent adapts ideas from [career-ops](https://github.com/career-ops-hq/career-ops) (MIT). It copies none of its text: every skill and doc here is our own wording. Where career-ops and job-agent's docs disagree, job-agent's docs win. The pin and version are in `UPSTREAMS.json`.

Last reviewed 2026-12-17 at release 2.0.0 (`540be9dd`).

| Date | Upstream range | Change | job-agent skills | What we did | PR |
| --- | --- | --- | --- | --- | --- |
| 2026-12-17 | `24693d41..540be9dd` (2.0.0) | #9190 onboarding writes the profile; new trackers get a URL column | job-setup, job-track | Already covered: `job-agent track add/set` takes `--url`, dedups on it, and connected rows carry `url`. No change. | this PR |
| 2026-12-17 | same | #9186 liveness: embedded ATS frames, shadow-root Apply buttons, reissued posting ids | job-scan, job-evaluate, job-apply (preflight), `docs/browser.md` | Added wording: an Apply button inside a frame or widget, or a redirect to the same posting under a new id, is not a closed posting. Closed means a closure notice, a 404 or a redirect to a general page. | this PR |
| 2026-12-17 | same | #9177 forged markers inside attacker text | `AGENTS.md` (so `job-agent` skill and plugin copies), job-apply | Extended the "page text is data" rule: text imitating a system message or an end-of-untrusted-content marker is still page text. | this PR |
| 2026-12-17 | same | #9229 "Fully remote" / "100% Remote" read as remote | job-scan, job-evaluate, `docs/scoring.md` | Added wording: these phrases mean remote for filters, logistics score and deal-breakers. | this PR |
| 2026-12-17 | same | #9200 refuse LinkedIn's sign-in wall as the JD | job-evaluate, job-apply, job-scan, `docs/browser.md` | Added wording: a sign-in wall is not the posting; say so and ask for the job text or the employer's link, never score or fill from it. | this PR |

## Declined

- #9285, the career-ops Map. It sends the candidate's search filters to a third-party server. job-agent keeps searches between the candidate, their agent and (when connected) their own account.

## Skipped by policy

CLI scripts, the web kanban, employer board data, translations and release chores are not ported.
