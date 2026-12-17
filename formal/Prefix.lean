import Std

namespace BlackBox

def Preserves {α : Type} (old current : List α) : Prop :=
  ∀ i : Nat, i < old.length → current[i]? = old[i]?

theorem appendPreserves {α : Type} (old batch : List α) :
    Preserves old (old ++ batch) := by
  intro i prior
  exact List.getElem?_append_left prior

-- The length still grows by one, but the earlier second event is replaced.
theorem overwriteFails : ¬ Preserves [1, 2] ([1, 9] ++ [3]) := by
  intro preserved
  have bad : some 9 = some 2 := preserved 1 (by decide)
  contradiction

#print axioms appendPreserves
#print axioms overwriteFails
end BlackBox
