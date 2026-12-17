----------------------------- MODULE Wait -----------------------------
EXTENDS Naturals, Sequences
CONSTANT Relaunch
VARIABLES launches, history
Init == /\ launches = 1
        /\ history = <<>>
Ready == history = <<>> \/ history \in {<<"pending">>, <<"timeout">>}
Observe(s) ==
    /\ Ready
    /\ history' = Append(history, s)
    /\ launches' = IF Relaunch /\ s = "timeout" /\ history = <<>>
                   THEN launches + 1 ELSE launches
Next == (\E s \in {"pending", "timeout", "success", "error"} : Observe(s))
        \/ (~Ready /\ UNCHANGED <<launches, history>>)
Bound == launches = 1 /\ Len(history) <= 2
=======================================================================
