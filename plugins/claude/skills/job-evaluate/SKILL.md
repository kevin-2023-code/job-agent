---
name: job-evaluate
description: "Decide whether one posting is worth applying to. Scores it A–F on six weighted dimensions against the candidate's goals, maps every must-have to evidence in their résumé, adds TrueInterview's match score and the company's real interview record when connected, and writes a two-minute report. Use when the candidate pastes a posting or link, asks \"is this worth applying to?\", \"am I a fit?\", or after a scan to go deeper on a shortlist."
---

# Evaluate a posting

> Connected vs local mode, the workspace, the `job-agent <command>` scripts and the rules: the `job-agent` skill (or `AGENTS.md`). Read it once per session.

<!--local-->
`docs/scoring.md` (in the job-agent folder) defines the dimensions, weights and grade bands. Read it once per session.
<!--/local-->

## Steps

1. **The posting.** A trueinterview.io link → `get_trueinterview_resource`. A job id → `get_job`. An employer link → fetch it (a LinkedIn or Indeed listing: ask for the employer's own link too; it has the full text and the real form). Note if it looks closed or older than 60 days.
2. **Already in play?** Connected: `get_job` says `tracked` and `prepare_application` says `already_tracked`; or `list_applications`. <!--local-->Local: `job-agent track find "<company>"`.<!--/local--> If they applied or skipped it, say so first.
3. **The candidate.** Connected: `get_resume`, `list_context_notes`. <!--local-->Local: `profile/profile.yml`, `profile/cv.md`. Both: `job-agent kb search "<company>"` for their own notes, past loops or a recruiter thread.<!--/local-->
4. **Fit score.** Connected: `match_resume_to_job` (`job_id`, or `job_description` with the posting text). Use its per-dimension scores and `missing_skills` as evidence for your own scoring, not a replacement for it. The rules for this call are in the section after these steps.
5. **The company.** Connected: `get_company_intel` (process, rounds, topic mix, how loops reported have gone). With a search tool: layoffs, funding, a freeze or reorg in the last six months. Two or three facts.
6. **Score.** Rate the six dimensions (their points are in the report template), one line of reason each, and add them up: A 85–100 (apply now), B 70–84 (apply), C 55–69 (maybe: only if it is quick or something specific makes it worth it), D 40–54 (skip, unless they have a reason the profile doesn't show), F below 40 (skip). Check deal-breakers first (any hit caps at D, name it). If `eligibility[]` on `get_job` (connected) rules them out (a clearance, no sponsorship), say that first.
7. **Must-haves.** Each hard requirement: `met` with the résumé line that shows it, `partial`, or `missing`. Don't stretch. Separate "doesn't have it" from "has it, but the résumé doesn't show it"; read the résumé before saying they lack something.
8. **Report.** Write the report<!--local--> to `reports/<company>-<role>-<yyyymmdd>.md`<!--/local--> (template below).
9. **Record it.** Connected: `track_application` with `status: "saved"` and a one-line `note` with the grade, only if they want to keep it; if they rule it out, `skip_job` with `why`. <!--local-->Local: `job-agent track add --company … --role … --url … --status evaluated --grade <G> --report <path>`.<!--/local-->
10. **Answer in five lines or fewer**: grade and verdict, the two strongest reasons, the biggest gap, the next step (tailor and apply / skip / talk to someone there first via `job-outreach`). Name the one edit to their real bullets that matters most. On a skip, say what would change your mind. If they want to apply anyway, that's their call: don't argue twice.

Never close a gap by inventing experience, and never suggest they claim something they didn't do.

## Connected

- **One identifier per `match_resume_to_job` call:** `job_id` for a posting from `search_jobs`, `application_id` for one already tracked, `job_description` for anything else (a page you read yourself, an emailed JD; the server fetches none). Pass the whole posting text, never a summary.
- **It spends the monthly AI allowance.** If `get_account` shows little left, say so before scoring. If `get_job` already returned a `match`, use it and don't pay again, unless they changed their résumé since.
- **Reading it.** Give its `percent` and `band` as returned, labelled as TrueInterview's match; never adjust it or make up a percentage for it. Mention the weakest of `dimensions`. `missing_skills[]` is what to address; pass on a `practice_url` when an entry carries one. `missing_skills: null` means the comparison could not be made: say that, never read it as "nothing is missing". Turn `suggestions[]` into specific edits to their real bullets.
- **The verdict.** Grade from the six dimensions as in step 6: `percent`, `band` and `dimensions` are evidence for the first two rows of the scores table, next to the must-haves from step 7 and the deal-breakers in their notes (`list_context_notes`). A deal-breaker hit caps the grade at D whatever the percent.
- **`ai_allowance_exhausted`:** compare `requirements` from `get_job` with `get_resume` by hand, and say it is your reading, not TrueInterview's score.

## Report template

```markdown
# <Company> — <Role>
<url> · evaluated <yyyy-mm-dd> · **Grade <G> (<score>/100) — <Apply now | Apply | Maybe | Skip>**
<TrueInterview match: NN% — when connected>

## Verdict
Two or three sentences.

## Scores
| Dimension | Score | Why
| --- | --- | ---
| Role & level fit | x/25 | …
| Skills match | x/25 | …
| Odds | x/15 | …
| Company & team | x/15 | …
| Comp & logistics | x/10 | …
| Goals | x/10 | …

## Must-haves
| Requirement | Status | Evidence
| --- | --- | ---

## Their interview
Process and rounds as reported (source), the topics that come up most. "No data" if none.

## Gaps and how to handle them
…
## Angle for the CV
…
## Red flags
…
## Questions to ask them
…
```

## Several at once

Connected: `match_resume_to_job` with up to 10 `job_ids` (a row each, best match first), then full reports only on the ones they pick; a verdict already on the board is reused. Ask before scoring more than three in a row: for a longer list, use the free `match` on the rows of `search_jobs` with `for_me: true`, and score only the finalists. <!--local-->Local: quick pass on title, level, location and deal-breakers first.<!--/local-->
