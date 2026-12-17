import Std

namespace BlackBox

theorem splitReplay {State Event : Type} (step : State → Event → State)
    (initial : State) (first second : List Event) :
    (first ++ second).foldl step initial =
      second.foldl step (first.foldl step initial) := by
  exact List.foldl_append

-- true records a finding; false leaves its status unchanged.
def seen (state event : Bool) := state || event

theorem resetFails :
    ([true] ++ [false]).foldl seen false ≠ [false].foldl seen false := by
  decide

#print axioms splitReplay
#print axioms resetFails
end BlackBox
