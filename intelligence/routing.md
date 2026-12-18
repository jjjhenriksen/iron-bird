# Synthetic review routing

Run node --test intelligence/routing.test.mjs on Node 24. Supply one discipline
per seat, the author ID, evaluation ID, minimum judged sample size and minimum
accuracy (inclusive). Each candidate supplies a specialist ID, exact modelPin,
profile path and trusted digest. Unreadable or corrupt evidence stops planning.

routeReviews maximizes filled seats, not average accuracy. Input order breaks
ties. A dual-qualified reviewer moves to electrical when another specialist
can cover mechanical. A null reviewer and zero-based unfilled index indicate
a vacancy. Never dispatch a partial plan. Distinct non-author IDs do not prove
independent models, credentials or sessions. Checkride roster and minimum
admission still apply separately. No live inference or dispatch occurs.

## Sharing a selection explanation

Use explainReviews with the same pinned inputs instead of sharing the private
routeReviews plan. Only supply public discipline labels and thresholds. Each
seat shows final matched sample statistics (not predicted reliability), or
null for a vacancy. Exclusions count candidate rows by first failed check:
author, no matching judged rating, insufficient sample, then low accuracy.
Qualified and assigned-elsewhere counts use distinct specialist IDs. Neither
a filled plan nor a large sample demonstrates live reviewer isolation.

Malformed policy or unreadable evidence returns blocked without partial
results or raw errors. Case IDs, file paths, digests, identities and model
pins stay private. Aggregates are not anonymization for small groups.
