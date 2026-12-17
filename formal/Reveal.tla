---------------------------- MODULE Reveal ----------------------------
EXTENDS Naturals, FiniteSets
CONSTANT Threshold
Seats == {"A", "B"}
VARIABLES pending, sealed, revealed
Init == /\ pending = [s \in Seats |-> 2]
        /\ sealed = {}
        /\ revealed = FALSE
Deliver(s) ==
    /\ pending[s] > 0
    /\ pending' = [pending EXCEPT ![s] = @ - 1]
    /\ sealed' = IF revealed THEN sealed ELSE sealed \cup {s}
    /\ UNCHANGED revealed
Open == /\ ~revealed
        /\ Cardinality(sealed) >= Threshold
        /\ revealed' = TRUE
        /\ UNCHANGED <<pending, sealed>>
Next == Open \/ (\E s \in Seats : Deliver(s))
             \/ (revealed /\ UNCHANGED <<pending, sealed, revealed>>)
Safe == revealed => sealed = Seats
=======================================================================
