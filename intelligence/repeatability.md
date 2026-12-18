# Reviewer repeatability

Run node --test intelligence/repeatability.test.mjs on Node 24. Synthetic
pass, fail, pass yields two distinct verdicts in three observations.

Call repeatability(plan, results) with a frozen plan of unique runId values,
caseId, immutable modelRevision, inputPin and settingsPin. Use lowercase
SHA-256 of the complete input and serialized settings respectively. Results
repeat those fields plus verdict (pass, fail or abstain). Plan changed
settings as a separate cohort. A result that drifts from its slot is invalid.

Missing results remain null in plan order. Leave timeouts missing, never
abstentions. Incomplete cohorts retain counts but cannot claim unanimity.
One observation is insufficient. Agreement measures consistency, not accuracy.
The caller authenticates pins and observations and keeps synthetic, replay
and live reports separate. This scorer does not launch models.
