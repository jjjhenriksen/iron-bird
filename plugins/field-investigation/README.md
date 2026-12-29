# Iron Bird Field Investigation

*Make evidence load-bearing.*

Which design was installed when the part failed? Check the serial and time
before deciding which inspections belong in the follow-up.

Synthetic example · `iron_bird_field_baseline`, `iron_bird_field_cohort`, `iron_bird_field_cause_sheet`

## Use and limits

From the checkout root, run `node plugins/field-investigation/build.mjs NEW_DIRECTORY`
on Node 24. Only the resulting directory and the OpenClaw host SDK are needed
for registration. Building does not install or enable anything.

All tools require synthetic: true. Use one integer clock for timed records.
- iron_bird_field_baseline: pass ordered designs (component JSON in text),
  installation history and query {slot, at, serial, approved}. Overlap is ambiguous.
- iron_bird_field_cohort: pass design, critical requirements, inspection assignments,
  failure {serial, id, characteristic}, action, pinned all-pass criterion and
  observations. Use [] for missing observations. Incomplete stays inconclusive.
- iron_bird_field_cause_sheet: supply a synthetic test, two opposing accounts,
  check {owner, observation} and independent pins {projectId, id, revision,
  sources: [{id, revision}, {id, revision}]}. Obtain expected revisions separately;
  never copy them from the accounts. Each source pin identifies an account.
  Duplicate or mismatched pins are rejected; revision `3` is not `"3"`.
  One account reports `sufficient` and one `contradicted` for the same test.
  These are supplied positions, not findings. The proposed observation is
  not run; no root cause is established. If the worksheet is blocked, compare
  both accounts with the original test and independently retained source
  revisions. Do not change the pins to make an account fit.

Run `node --test plugins/field-investigation/package.test.mjs` from the checkout
for worked inputs and a disposable SDK stub. Each call reconstructs local state.
No authentication of input, physical inspection, disposition or release.
