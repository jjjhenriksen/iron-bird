# Synthetic measurement transfer in Chrome

From the pinned repository root with Node 24, locally resolvable
playwright-core (tested with 1.60.0) and sandboxed Chrome, run
`node scripts/learning-browser.mjs`. No downloads or student data.
Missing prerequisites block this optional check; failure is not a pass.

Read each restored snapshot separately. After three attempts with only load
credited, compare `temperature (temperature): assisted` with
`temperature (temperature): not passed`. The first answer was guided;
the second was wrong. Both leave mastery locked. Parentheses identify the
attempt, so a later retry such as `temperature-3` is distinct from the
first exposure. A correct retry marked `previously seen` is practice.

The successful branch restores counts 0, 1, 2, 2, 3. At mastery the form
shows Unlocked without another question or hint button.
The guided bore answer uses a hint and rubric revision 1. The load and
temperature cases use revision 2 with unchanged criteria. A wrong upper
bound (+4 instead of -4) stays locked. A separate branch from the same
pre-temperature snapshot submits -4 on first exposure, not as a retry.

Pressing Enter with an empty or whitespace-only answer leaves the case
editable. It records no attempt and preserves any hint already requested.
A nonblank wrong answer still counts as a failed attempt.

These three bounds are integers. Enter plain decimal digits with an
optional sign and optional zero fractional part, not exponent or radix
notation. From the same saved state, -4.00 unlocks but -4.0000000000000001
stays locked after restore, even though JavaScript rounds both to -4.

Ask for a temperature hint and restore the saved context before submitting
-4. Only load counts: the attempt stays assisted and mastery stays locked.
The fixture saves the hinted attempt ID when help is requested and clears
it after recording the answer. Without help, the same answer unlocks.

After the first three cases, a locked learner retries the most recent
unresolved miss. With one independent pass and one miss, the fourth
prompt targets load or temperature according to which was missed.
Miss both and the next two correct retries address temperature then
load. Both remain uncredited. With no outstanding miss, practice cycles
while locked; repeated families cannot supply fresh transfer evidence.
If fewer than
two families earned credit on first exposure, this set alone cannot
establish mastery. A fresh blank context must see no progress.

Chrome runs the real rubric, hint and mastery modules against a test-only
form. The harness supplies grading, family labels and exposure history.
Playwright transfers localStorage in memory between disposable contexts;
the unlock is recomputed from restored observations. This does not test
a shipped learner UI, flight prerequisites, server storage, identity or
resistance to editing browser data. Run separately from npm run check.
