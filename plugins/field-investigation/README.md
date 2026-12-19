# Iron Bird Field Investigation

*Make evidence load-bearing.*

Which design was installed when the part failed? Check the serial and time
before deciding which inspections belong in the follow-up.

Synthetic example · `iron_bird_field_baseline`, `iron_bird_field_cohort`

## Use and limits

From the checkout root, run `node plugins/field-investigation/build.mjs NEW_DIRECTORY`
on Node 24. Only the resulting directory and the OpenClaw host SDK are needed
for registration. Building does not install or enable anything.

Both tools require synthetic: true. Supply JSON records on one integer clock.
- iron_bird_field_baseline: pass ordered designs (component JSON in text),
  installation history and query {slot, at, serial, approved}. Overlap is ambiguous.
- iron_bird_field_cohort: pass design, critical requirements, inspection assignments,
  failure {serial, id, characteristic}, action, pinned all-pass criterion and
  observations. Use [] for missing observations. Incomplete stays inconclusive.

Run `node --test plugins/field-investigation/package.test.mjs` from the checkout
for worked inputs and a disposable SDK stub. Each call reconstructs local state.
No authentication of input, physical inspection, disposition or release.
