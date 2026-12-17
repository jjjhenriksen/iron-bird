# Following a change through dependents

Run `lean +leanprover/lean4:v4.36.0 formal/Closure.lean` with Std
(commit 611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9).

For any fixed relation from a changed record to its dependents, an affected
set containing the seed and closed under every outgoing edge contains
every node reachable by a finite path, including the seed. Induction on
the path needs neither acyclicity nor a finite graph. It proves inclusion,
not minimality, termination or completeness of the supplied links.

On 0 → 1 → 2, the seed and its direct neighbors omit reachable node 2.
At 09f1c3e, packages/core/index.mjs lines 317–327 trace edition impact
from a claim. For dependency records, toId is the prerequisite and fromId
its dependent. Iteration visits newly added Set entries before filtering
the resulting claims. Assume stable IDs and a fixed, validated snapshot.
Run `node --test packages/core/edition.test.mjs`. In a temporary copy,
iterate over [...affected] instead of affected: the diamond test misses D.
This bounded test does not prove JS equivalence. The theorem does not turn
packages/proof/records.mjs invalidate, which checks listed dependencies,
into a transitive traversal or establish automatic host invalidation.
