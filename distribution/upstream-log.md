# Upstream log

Maintainers only. What each review of the upstream project (named in `THIRD_PARTY_NOTICES.md`) brought, what was
left out, and why. The commit last reviewed is in `distribution/upstream.json`; how to port is in
`.claude/skills/upstream-port/SKILL.md`. Read this before a review, so a change that was declined isn't argued
twice, and add a section after it. Numbers are the upstream's pull requests. Nothing here is shipped.

## 2026-12-28 · Full-depth port of `5b90d4e8`

Every mode was compared with its skill rule by rule and the gaps closed, mostly in new `references/` files beside each
`SKILL.md` (listed in `distribution/upstream.json`). Of 829 rules checked, 176 were complete, 314 thin, 275 missing, 63 not
applicable, and 1 conflicted with ours, which stays: upstream never suggests editing the scoring, while the candidate may
edit the weights here.

**Now taken, against an earlier "left out" or "no counterpart"**

- A request inbox for runs (`job-run`, `requests.md`; notes on the account, or `data/inbox.md`).
- The LaTeX layout has a summary section (part of #9667).
- The triage brief is rebuilt when the candidate's pay changes (#8483).

**Lighter than the upstream on purpose:** `job-apply` and `job-run` leave more to the agent. A run asks for no approval, doesn't
stop after repeated failures (#9944) and passes over no role for its grade or a suspicious look; the summary names these.
The skills say nothing about checks for a person (`tests/apply-freedom.test.mjs`).

**Left out, and why**

- Plumbing: command lines, paths, flags and exit codes, locks and merge mechanics, report numbers, machine summaries and
  payload files, caches, hash manifests, spend tiers and model routing, per-CLI setup, runner scripts, terminal windows and
  job cards, session titles.
- Community and web: the shared map of who is hiring and the registry (as before), share suggestions, the hired wall,
  community asks, the dashboard, web callouts, the browser extension and git commits of saved postings.
- Needs a script we don't have: a parser per company's careers page, a template picker, a phone contact export. The
  upstream's cut-offs for reusing a résumé and its ATS deductions live in scripts that aren't in its checkout, so the skill
  describes the criteria.
- Ours differs on purpose: the candidate's signed-in browser rather than an isolated one; who submits is `apply_by`, not
  always the candidate; nothing is read behind a login; letters and résumés follow the posting's language; a tailored
  résumé only on the candidate's yes; requirement importance is weighted in the score; no letter grade for the ATS score
  and no made-up conviction score (A–F means job fit); no bonus or penalty by contract type; a comparison with other offers
  only when the offers are real; one question at a time only in the profile interview; no link that promotes the upstream.

## 2026-12-28 · `3bee741a..5b90d4e8` (196 commits, 32 mapped files, still 2.0.0) · Job Agent 0.6.6

**Taken, in our own words or code**

| What | Upstream | Where |
| --- | --- | --- |
| "Filled" closes a posting only when it reports a hire; an Apply link that lands on the employer's site is a handoff; a deleted channel post says nothing about the job | #9738, #9963, #10174, #8320, #9690 | `job-evaluate` (`liveness.md`) |
| More boards that repost other employers' jobs | #9283, #9557, #10165 | `scripts/lib/liveness.mjs` |
| The language in a link after the `#` is no part of the posting | #9850 | `scripts/lib/liveness.mjs` (`linkKey`) |
| "Snr" is senior, "Jnr" junior, "Semi Senior" the middle level | #10115, #10209 | `scripts/lib/words.mjs` |
| Notes for Sweden | #8299 | `job-evaluate` (`markets.md`) |
| A do-not-apply list that can't be read is not an absent one | #8929 | `job-run` |
| A figure a reworded bullet dropped is named; the finished PDF's text can be selected and copied | #9940, #9038 | `job-tailor` |
| Contact labels in the email's language | #9556 | `job-outreach` (`application-email.md`) |

**Ours already:** a reply restarts the follow-up clock (#9859), accents folded in a guessed board name (#10022), every place of
a Lever posting (#10094), a region's code before a country that isn't the US (#9398), Codex's sandbox
set outright on a scheduled run (#9194), a CV read without inventing or rewriting
(`cv-ingest`, #6204: `job-profile`).

**Left out, and why**

- The map of who is hiring (#10010) and the registry's plugins (#9681, #9158): as on 2026-12-23.
- Labels in the profile's language (#9556): ours follow the email's, which follows the posting's.
- Swedish words on an Apply button (#10203): ours asks the job system or has the agent read the page.
- A script that reads the PDF back (#9038): it needs Poppler; the skill has the agent look.
- The fact check's HTML spaces, comments and credential fields (#9941, #9035, #9914): ours reads Markdown and the server's JSON.
- Accents written two ways in a reply (#10002): the agent matches replies, no script does.
- A summary and a portfolio in the LaTeX template (#9667), stopping a batch after three failed workers (#9944), the agent
  inbox, locks, tracker, dashboard, web and employer-list changes: no counterpart here.

## 2026-12-24 · `ea1dfb3b..3bee741a` (41 commits, still 2.0.0) · Job Agent 0.6.4

**Taken, in our own words or code**

| What | Upstream | Where |
| --- | --- | --- |
| A tool from a project or another employer doesn't move into this job's bullet | #9923 | `job-tailor` |
| A job number left over from another link doesn't stand in for the posting the link names | #9885, #9897 | `scripts/lib/liveness.mjs` |

**Ours already:** Lever, Ashby, SmartRecruiters, Workable and Recruitee links never read such a leftover number.

**Left out, and why**

- PeopleForce (#8908): one more job system, added when candidates ask for a company that uses one.
- A warning in the fact check for a tool from another entry (#9923): ours reads the records as one, and a candidate may have
  used a tool in both places, so the skill has the agent check and ask.
- The headless Pi rule (#7342), headings without "CRITICAL" (#9590), pay caps in the posting's language (#9712), "or
  equivalent" after a years bar (#9813), tracker, batch, dashboard, web and employer-list changes: no counterpart here.

## 2026-12-23 · `f0b2e39e..ea1dfb3b` (642 commits, 1.41.0 → 2.0.0) · Job Agent 0.6.0

Includes the two reviews that were waiting: `24693d41..540be9dd` (job-agent#11) and `540be9dd..15d4c1fa` (job-agent#12).

**Taken, in our own words or code**

| What | Upstream | Where |
| --- | --- | --- |
| A form that asks for references: whose details, on whose word, and nowhere else | #9425 | `job-apply` (`answering-fields.md`), `scripts/kb.mjs` |
| Every number, date, employer and skill in a draft has a source, or comes out | #9138, #9175, #9641, #9688 | `scripts/lib/facts.mjs`, `job-tailor`, `job-apply` |
| Closed only on the page's own word about this posting; a frame, a moved number and a sign-in wall are not that | #9186, #9200, #9675, #8339 | `job-evaluate` (`liveness.md`), `job-apply` (`preflight.md`), `job-scan` |
| A posting the public board doesn't list may be unlisted, open to people with its link (Recruitee has the same) | #9093 | `scripts/lib/liveness.mjs`, `job-evaluate` (`liveness.md`) |
| A closed line is ticked off, a gated one stays with what it needs, both in the candidate's language | #9533, #9325 | `job-scan`, `job-evaluate` |
| Remote in other words ("Work from Home", "Fully Remote"), and not when the text denies it | #9229, #9445, #9491, #9388, #9564, #9567 | `scripts/lib/remote.mjs`, `job-scan`, `docs/scoring.md` |
| Places by code, city, state and region: our own reading, checked against 313 spellings the upstream met and 20,000 real postings | #8869, #8986, #9481, #9525, #9532, #9562, #9691, #9719, #9792 | `scripts/lib/places.mjs`, `place-names.mjs`, `match.mjs` |
| One posting under several links is one row | #9571, #9673, #9715 | `scripts/lib/liveness.mjs` (`linkKey`), `same-job.mjs` |
| Workable and Recruitee boards; Lever's pay section belongs to the posting | #9037 | `scripts/lib/boards.mjs`, `discover.mjs` |
| A board that answers "too many requests" is waited out once a run, and Workable is asked one at a time | #9509, #8847 | `scripts/lib/boards.mjs`, `discover.mjs` |
| Setup starts on a greeting, notices the example profile, offers the first scan | #8793, #9190 | `job-setup`, `job-sync`, `scripts/lib/example.mjs` |
| Text that poses as a system message, a tool's output or the end of the quote is still page text | #9177 | `AGENTS.md`, `job-apply`, `job-evaluate` (`legitimacy.md`) |
| A refused invitation is no interview; "decided not to progress" is a rejection | #9336, #9781 | `job-track` (`inbox.md`) |
| One date format and no icons before contact details; a proof link only when the candidate gave it | #9384, #9730 | `job-tailor` |
| Say only what the records hold about a contact | #9483 | `job-outreach` |

**Ours already:** the tracker's link column (#9190), titles kept apart by a number (#9148), probation in Turkey under a collective
agreement (#9629), application-system quirks (#9410), a take-home brief (#9408), a form answer without a stock claim (#9531).

**Left out, and why**

- The shared map of who is hiring (#9285, #9420, #9474): it sends the candidate's filters and companies to a server that is
  neither theirs nor their account.
- Third-party plugins from a registry (#8436, #8238): code we can't answer for, next to a candidate's data.
- A script that screens posting text (#9083): our scripts never hand a posting's text to the agent, so the rule sits in the
  skills, where the agent reads the page.
- One question at a time in setup (#8793): ours asks everything open in one message.
- CVs and emails in the profile's language (#9510): ours follow the posting's language.
- A closed job on a company's own page, looked up on a guessed board (#9143): a wrong guess answers "gone" for a job that is
  open, so ours says it doesn't know and sends the agent to the page.
- The other job systems (#8900, #8353): added when candidates ask for a company that uses one.
- The updater, the dashboard and web pages, job cards in the terminal, translations, pay annualised from shifts, the triage
  brief's pay review (#8483): no counterpart here.

## 2026-12-08 · up to `f0b2e39e` (1.41.0) · Job Agent 0.5.0

The first port under this process: every skill was compared with its upstream counterpart (the table in
`distribution/upstream.json`), and the notes by country, the posting checks, offers, proposals, learning and the record of
corrections were added.
