import Std

namespace BlackBox

theorem splitReplay {State Event : Type} (step : State → Event → State)
    (initial : State) (first second : List Event) :
    (first ++ second).foldl step initial =
      second.foldl step (first.foldl step initial) := by
  exact List.foldl_append

theorem replayBatches {State Event : Type} (step : State → Event → State)
    (initial : State) (batches : List (List Event)) :
    batches.flatten.foldl step initial =
      batches.foldl (fun state batch => batch.foldl step state) initial := by
  induction batches generalizing initial with
  | nil => rfl
  | cons batch rest ih =>
    simp only [List.flatten_cons, List.foldl_cons, splitReplay]
    exact ih _

-- true records a finding; false leaves its status unchanged.
def seen (state event : Bool) := state || event

theorem resetFails :
    ([true] ++ [false]).foldl seen false ≠ [false].foldl seen false := by
  decide

#print axioms replayBatches
#print axioms splitReplay
#print axioms resetFails
end BlackBox
