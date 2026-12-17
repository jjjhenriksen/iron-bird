# Split replay

Run `lean +leanprover/lean4:v4.36.0 formal/Replay.lean` with Lean
611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9 and Std. Both replay theorems report
propext and Quot.sound; the counterexample needs no axioms.

For any pure deterministic step, initial state and two finite ordered
batches, folding the concatenation equals folding the second batch from
the complete state after the first. By induction, replayBatches extends
this to any finite list of batches, including empty ones, in the same
event order. No commutativity is assumed. Resetting
the state loses a seen finding when the suffix contains only a no-op.

At 6fb48d2 packages/black-box/index.mjs reconstruct and reviewerMetrics
derive traces and outcomes from ordered history. appendBatch reloads prior
links before validating new events. The implementation replays stored rows;
it does not implement a checkpointed fold. Run
`node --test packages/black-box/split.test.mjs` to compare all five two-batch
and 15 three-batch splits of a four-event history against one full import
on memory and in-memory SQLite. The finding is disputed then upheld.
Without the prefix the evidence link fails. This fixture does not establish
general JS equivalence, crash recovery or storage durability.
