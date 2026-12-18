------------------------- MODULE Collector -------------------------
EXTENDS Naturals
CONSTANT Guard
VARIABLES phase, claimed, waits
Callers == {1, 2}
Init == /\ phase = [i \in Callers |-> "new"]
        /\ claimed = FALSE
        /\ waits = 0

Enter(i) ==
    /\ phase[i] = "new"
    /\ IF Guard /\ claimed
       THEN /\ phase' = [phase EXCEPT ![i] = "denied"]
            /\ UNCHANGED <<claimed, waits>>
       ELSE /\ claimed' = TRUE
            /\ phase' = [phase EXCEPT ![i] = "first"]
            /\ waits' = waits + 1

Retry(i) ==
    /\ phase[i] = "first"
    /\ phase' = [phase EXCEPT ![i] = "second"]
    /\ waits' = waits + 1
    /\ UNCHANGED claimed

Finish(i) ==
    /\ phase[i] \in {"first", "second"}
    /\ phase' = [phase EXCEPT ![i] = "done"]
    /\ UNCHANGED <<claimed, waits>>

Next == \/ \E i \in Callers : Enter(i) \/ Retry(i) \/ Finish(i)
        \/ /\ \A i \in Callers : phase[i] \in {"done", "denied"}
           /\ UNCHANGED <<phase, claimed, waits>>

Budget == waits <= 2
Exclusive == \A i, j \in Callers :
    (phase[i] \notin {"new", "denied"} /\ phase[j] \notin {"new", "denied"}) => i = j
====================================================================
