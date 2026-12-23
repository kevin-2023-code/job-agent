# Sending it: the candidate's setting

The candidate sends every application. You hand over the answer sheet below, or fill the form and stop before Submit, and they send it. TrueInterview itself never submits anything.

## The handover

One message, in this order:

1. **The role and the link:** company, role and `apply_url`. On a LinkedIn or Indeed listing, they press its Apply to reach the form.
2. **The résumé to upload:** its filename and link (`resume_file`, good for an hour), the tailored file if they chose `tailor_resume`, or the local file they named.
3. **The answer sheet,** in the form's order: each label as the form prints it, then the answer. A dropdown answer is the option text to pick. A draft they approved goes in whole.
4. **The list:** what is theirs to answer on the page, what you left blank and whether it is required, and what you are unsure of.
5. **What to watch for** on this system, in a line or two.
6. **What happens next:** they open the page, fill it in and press Submit. They paste you anything the sheet doesn't have. They tell you when it went in, and you log it.

## The sheet

Plain text, one field per line, so it pastes cleanly:

```
Stripe, Senior ML Engineer (Greenhouse)
Form:   <apply_url>
Résumé: Ada_King_Resume.pdf, <resume_file.url> (the link works for an hour)

First name → <from your résumé>
Last name → <from your résumé>
Email → <from your résumé>
Phone → <from your résumé, with the country code>
LinkedIn profile → <from your résumé>
Are you legally authorized to work in the United States? → Yes
Will you now or in the future require sponsorship? → No
Desired salary → $240,000 (you told me)
Why do you want to work at Stripe? → <the draft you approved, in full>
How did you hear about this job? → Company website (you told me)

Theirs on the page: gender, race, veteran status, disability (all voluntary)
Left blank:         Pronouns (optional), Website (optional)
Unsure:             "Years of Python experience": picked 5-7 from your résumé dates

Upload the résumé first: Greenhouse fills the name and contact fields from it, so check those against this sheet. Paste me any question that isn't here. Press Submit yourself, then tell me it went in and I'll log it.
```

On a real sheet every answer is the real value. Keep a draft's full text on the sheet, not a summary, so they can paste it as it is.

## While they fill it in

- **Wait for them.** You don't open the page, follow along or check it for them.
- **A question the sheet doesn't have:** they paste it, and you answer it from the same records, in the order `references/answering-fields.md` gives. An open question gets a draft, shown first. What no record answers, ask. Never invent a fact. Keep each new question and its answer for the log.
- **A sign-in, an account, a verification code or a CAPTCHA:** theirs. When you know this system asks for one, say so in the handover, so it doesn't surprise them.
- **Something sensitive you didn't expect** (bank details, a national ID number, payment, a fee): warn them. A real application rarely asks for this up front.
- **They ask you to press Submit for them:** that stays theirs here; offer to go through the sheet with them field by field.

## After they press Submit

They press it once. What they tell you decides the next step:

- **It went in** (a thank-you page, a confirmation email, a reference number): go to `references/logging.md`. Ask for the reference number, for the note.
- **A validation error:** ask what it says, word for word, and help put it right. A changed answer goes back on the sheet.
- **Nothing clear happened, or the page errored:** tell them not to press it again until they know whether it went in. Their email or the employer's portal will say. A double submission looks bad.
- **Not now:** nothing went in. Offer `track_application` with `status: "saved"`, so the role isn't lost.

Log it as applied only after they tell you it went in. Never tell them it went through on your own guess: say what they told you.
