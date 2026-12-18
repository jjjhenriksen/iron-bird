# Verification by design revision

Run node --test packages/core/verification-matrix.test.mjs from the root.
Call verificationMatrix(design, requirements, evidence) with Core v1 pins
(schemaVersion, projectId, id, revision). Supply one project and one current
requirement per ID, each with a method. Each evidence pin also carries
design and requirement pins, method, and outcome. Use unique evidence IDs.

For the same design ID, requirement ID and method, a revision mismatch
goes in stale, not current. Missing matching results leave a row untested.
Only unanimous current pass outcomes yield verified; fail, blocked or
inconclusive leave the row unresolved. Keep the stale history for review.
The synthetic example shows verified mass, stale span and untested load.

Use a trusted plan and results from one evidence mode per call. This report
does not authenticate evidence, infer completeness of the plan, re-evaluate
measurements or confer physical acceptance. A link alone is not a pass.
