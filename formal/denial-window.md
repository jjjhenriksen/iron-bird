# Checkride denial window

Source: packages/checkride/index.mjs at b9ef738ffdbd11128905f4e04d6f61a16226a1aa.
For a pinned board, createCheckride samples issuedAt, seal samples now
(sealedAt), and validateReceipt parses deniedAt into time (denied).
Assume valid canonical ISO instants, exact integer milliseconds on one
clock, and all other receipt checks satisfied.

For all integer triples accepted by the modeled comparison, elapsed time
from issue to denial is nonnegative and no greater than the interval
from issue to seal. For ordered endpoints both endpoints are accepted,
including a zero-duration interval. A reversed interval admits no denial.

From the repository root with Z3 4.15.3 and Node 24.22.1:

    z3 formal/denial-window.smt2
    node --test packages/checkride/receipts.test.mjs

Expect unsat for each violation query, then sat for the weakened rule
without the lower bound: issued 100, denied 99, sealed 102. The actual
board rejects that witness. The pinned denial window test exercises seven
triples, including a clock reversal. These examples are not a refinement
proof. The model does not verify parsing, clocks, audit authenticity,
host isolation or the occurrence of a denial. Z3 is a separate check,
not required by the standalone Node suite.
