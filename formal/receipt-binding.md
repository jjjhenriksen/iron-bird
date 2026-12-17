# A pinned receipt belongs to one task

For any assignment of abstract keys, an authenticated receipt with a task
ID distinct from the assigned session cannot satisfy the modeled pinned
acceptance guard. No bound on key count is needed. Assume distinct session
identifiers, stable typed values, equality-preserving representation and
trusted host authentication of the entire payload. Authentication is an
assumption, not a signature check implemented by Checkride.

At b9ef738, packages/checkride/index.mjs:96–108 looks up the session and
calls validateReceipt for pinned boards. Lines 15–19 compare taskId with
task.sessionId (assigned), reviewer, revision and pin. otherChecks assumes
all remaining conditions pass, including denial timing and unique hashes.
This excludes unpinned boards and does not prove host isolation, actual
authenticity, session generation or JavaScript equivalence.

Run Z3 4.15.3: `z3 formal/receipt-binding.smt2`. Expect sat (matching
receipt possible), unsat (wrong task accepted), sat (remove only task
equality). The last witness has two different keys with reviewer, revision
and pin equal. The middle query rules out the bad state, not valid receipts.

Implementation cross-check (Node 24.22.1):
`node --test packages/checkride/receipts.test.mjs` passes three tests.
In a temporary export of packages/checkride remove only
`taskId === task.sessionId &&` from validateReceipt and rerun. The first
test fails with “Missing expected exception”; the other two pass. This
mutation checks test sensitivity, not which malformed input fails first.
