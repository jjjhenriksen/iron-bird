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
