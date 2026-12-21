# career-ops upstream

job-agent's skills learn from [career-ops](https://github.com/career-ops-hq/career-ops) (MIT), a
job-search CLI with a similar loop. Nothing is copied: a change upstream that alters what one of
our skills should do is rewritten here in job-agent's own words. Where career-ops and job-agent's
docs disagree, job-agent wins. Anything that sends the candidate's data to a third-party server,
or that only serves the career-ops CLI, is declined.

The pin is in `UPSTREAMS.json` (`career-ops`).

## Reviewed ranges

| Date | Range | Adapted | Declined or not applicable |
| --- | --- | --- | --- |
| 2026-12-21 | `540be9dd..15d4c1fa` (195 commits, career-ops 2.0.0; first review, starting from the 2.0.0 release) | `job-evaluate`: a plainly closed posting stops the evaluation, and an empty or framed page is not proof of closure (career-ops `oferta` liveness gate, #9533). `job-outreach`: say only what the records hold about a known contact (career-ops #9483). `job-scan`: "Work from Home", "WFH" and "Telecommute" are remote (#9491, #9445). `job-tailor` (local): one date format and no contact icons (#9384, `verify-ats`) | The career-ops Map and its scan summary (#9285, #9474, #9420): sends search filters to a third-party server. Registry plugins (#8436, #8238): third-party CLI plugins. Location region codes, comp and relative-age parsing, URL keys, provider fixes, the dashboard, web UI, i18n and CLI flags: CLI internals with no skill-level change |
