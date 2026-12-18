# Trace a failure through a system

Run node --test packages/core/hazard-trace.test.mjs from the root on Node 24.
Call traceHazards(mode, records) with a Core v1 mode pin and records carrying
the same projectId and system revision. Each record has a unique id, kind,
text and next (an array of IDs in that snapshot). Follow mode → effect →
hazard → mitigation → evidence. Evidence ends a path with an empty array.

A stuck-clear sensor leaves the controller without a stop request. The cart
misses its stop. Remove the mitigation link and the path ends at that hazard
as uncontrolled, even if the guard still exists elsewhere. Missing evidence
is distinct from a missing mitigation. Earlier breaks remain incomplete.
Inspect all branches: a linked path cannot clear another branch.

Evidence-linked describes connectivity only, including inconclusive or
failed trials. This does not establish mitigation effectiveness, completeness
of the hazard inventory, acceptable risk or physical safety.
