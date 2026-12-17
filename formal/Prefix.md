# Black Box history after append

Run `lean +leanprover/lean4:v4.36.0 formal/Prefix.lean` (Lean commit
611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9, Std). Both axiom reports
list only propext.

For any finite old history and batch of immutable events, appending the
batch preserves the event at every valid old index. Empty batches are
included. Growing [1,2] to [1,9,3] instead changes index 1: length alone
cannot establish preservation.

At 838c189 packages/black-box/providers.mjs:15–19 concatenates memory
rows. Lines 37–48 read SQLite rows by project in sequence order and
insert a batch in a transaction. Assume successful serialized commits,
fresh increasing sequence numbers and no out-of-band edits. Run
`node --test packages/black-box/prefix.test.mjs` for three nonempty
batches with intentionally unsorted IDs and empty commits before, between
and after them on both providers. SQLite runs in memory.

The theorem covers list append, not provider equivalence, crash recovery,
storage durability or authentication.
