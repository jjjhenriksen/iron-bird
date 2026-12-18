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

After reveal, each dispute includes `conflictScope`. For the same requirement,
`within-seat` means only one actor supplied both met and unmet and no other
actor took either position. `across-seats` means distinct actors took opposing
positions without contradicting themselves. `both` means both patterns occur.
Uncertain findings stay visible but do not establish either pattern. These
are exact actor IDs, not verified people. All three cases need human review.
