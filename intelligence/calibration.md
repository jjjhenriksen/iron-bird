# Specialist confidence calibration

On Node 24 run `node --test intelligence/calibration.test.mjs`. In the synthetic
mechanical sample, eight of ten predictions at 90% confidence are correct.
That is 80% observed correctness, ten percentage points below confidence.
One additional abstention leaves both the denominator and gap unchanged.

Call `calibration(rows)` from `./calibration.mjs` once per specialist revision
and evaluation set. Keep synthetic, replayed and real runs separate. Supply
plain records with unique case id, discipline, externally judged outcome
(correct or wrong) and numeric confidence in [0,1]. Use outcome abstain
without confidence for an explicit abstention. Missing replies are not
abstentions; this function cannot check completeness or authenticate labels.

Within each discipline, exact numeric confidence values form separate buckets
in first-seen order. Inspect n, correct, observed (correct/n), absolute gap
(|confidence − observed| rounded to 12 decimal places) and case outcomes.
Abstentions have a count and separate IDs. An all-abstention group has no
buckets, not zero accuracy. Small samples cannot establish reliability.
