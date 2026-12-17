# Two-seat reveal check

Base b9ef738ffdbd11128905f4e04d6f61a16226a1aa, Node 24.22.1.
Run `node --test formal/seal-traces.test.mjs` at the repository root.

Each word starts a fresh unpinned createCheckride board from
packages/checkride/index.mjs with two distinct assignments and no injected
findings. A and B submit one fixed finding via seal; X attempts an unknown
session; R calls reveal. Calls are synchronous with distinct session IDs.

The oracle tracks missing identities, not the production seal count.
Each missing seat may seal once. Reveal requires neither seat missing
and returns both finding IDs exactly once. Failed actions leave the
oracle unchanged; after disclosure every action in this alphabet fails.
Compare success or refusal after each action for all 1 + 4 + 16 + 64 +
256 + 1024 = 1365 words through length five.

The second test imports an in-memory copy with the reveal threshold
reduced by one. AR must diverge: only A sealed, yet disclosure succeeds.
If the source guard changes, reassess the mutation before reusing it.

This finite comparison excludes other inputs, longer traces, concurrent
calls, withdrawal, receipt validation and host confidentiality.
