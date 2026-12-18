# Critical drift across two synthetic windows

Run node --test intelligence/drift.test.mjs on Node 24. Both windows score
one of two correctly, but the spar changed from correct to wrong. An extra
unmatched case cannot replace a missing pair.

Pass drift the profile identity, discipline, earlier and later {window, path,
digest} records from separate saveProfile runs, critical case IDs and a
predeclared minimum pair count (at least two). The caller authenticates window
order, independent runs and digests. The evaluation ID must pin the same
inputs, settings and judging rubric; never reuse IDs for changed cases.

Only judged pairs count. Missing critical pairs or too few matches make
the result inconclusive even when individual losses are visible. This is a
case-level alert, not statistical inference, live competence or a rollback.
