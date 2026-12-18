# Sealed disagreement triage

Run `node --test intelligence/triage.test.mjs` on Node 24. The trusted
coordinator owns triageBoard and passes each reviewer only its own task.
Seal findings with unique id, original text, canonical requirement ID and
position (met, unmet or uncertain). Keep the protected roster and any
required receipt pins under host control.

Reveal once after all seals. The summary groups opposite positions by
requirement, retaining uncertainty and dissent in disputed groups. Injected
fixtures are not reviewer votes. An empty queue is not approval. Continue
challenges on the returned coordinator board; no disposition is inferred.
This synthetic in-memory projection does not establish live session isolation.

After reveal, report events retain each tagged finding’s requirement and
position in payload.triage. The SQLite reopen test checks these against
the original split. Ordinary untagged findings and older logs have no
such field; do not infer a position from their text. These labels are
coordinator inputs, not independently authenticated reviewer statements.

After reveal, each dispute includes `conflictScope`. For one requirement,
check whether the same actor supplied both met and unmet, and whether
different actors supplied opposing positions. The first check alone gives
`within-seat`, the second alone gives `across-seats`, and both checks give
`both`. For example, if one actor reports both positions and another reports
met, both checks hold. Uncertain findings stay visible but establish neither
pattern. These are exact actor IDs, not verified people. All three cases
need human review.

## Replay the original disagreements

Keep the coordinator's `receipt` from `review.reveal()` separately from the
Black Box export. After `board.beginVerification()`, use the original finding
events from `board.report().events` in order, without later challenges or
dispositions. Import those findings alone into an empty Black Box. After
reopening, call `replayTriage(receipt, box.exportJSON(receipt.projectId))`
from this module. Use the exact export string: even reformatting fails the
SHA-256 check. On mismatch, recover the original snapshot and trusted receipt;
do not generate a new digest from the suspect data.

Replay returns only the synthetic summary, not a board or authority to act.
The digest detects changes relative to the retained receipt. It cannot
authenticate the reviewers or detect replacement of both inputs.
