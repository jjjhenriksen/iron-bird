---------------------------- MODULE Crash ----------------------------
EXTENDS Naturals
CONSTANT Split
VARIABLES staged, marker, recovered, visible
Init == /\ staged = 0 /\ marker = 0
        /\ recovered = FALSE /\ visible = 0
Write == /\ ~recovered /\ staged < 2
         /\ staged' = staged + 1
         /\ UNCHANGED <<marker, recovered, visible>>
Publish == /\ ~recovered /\ staged = 2 /\ marker < 2
           /\ marker' = IF Split THEN marker + 1 ELSE 2
           /\ UNCHANGED <<staged, recovered, visible>>
Restart == /\ ~recovered
           /\ visible' = marker
           /\ recovered' = TRUE
           /\ UNCHANGED <<staged, marker>>
Next == Write \/ Publish \/ Restart
        \/ (recovered /\ UNCHANGED <<staged, marker, recovered, visible>>)
Atomic == recovered => visible \in {0, 2}
======================================================================
