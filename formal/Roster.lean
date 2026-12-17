import Std

namespace Checkride

-- Finite sets represented by duplicate-free lists; order is irrelevant.
theorem coverage {α : Type} (keys assigned : List α)
    (unique : keys.Nodup) (authorized : keys ⊆ assigned)
    (count : keys.length = assigned.length) :
    ∀ x, x ∈ keys ↔ x ∈ assigned := by
  intro x
  refine ⟨fun hx => authorized hx, ?_⟩
  intro hx
  by_cases present : x ∈ keys
  · exact present
  · have larger : (x :: keys).Nodup := List.nodup_cons.mpr ⟨present, unique⟩
    have sub : x :: keys ⊆ assigned := by
      intro y hy
      rcases List.mem_cons.mp hy with rfl | old
      · exact hx
      · exact authorized old
    have bound := larger.length_le_of_subset sub
    rw [List.length_cons, count] at bound
    exact False.elim (Nat.not_succ_le_self _ bound)

-- Without authorization, an outsider can replace session 2.
theorem outsider :
    [1, 3].Nodup ∧ [1, 2].Nodup ∧ [1, 3].length = [1, 2].length ∧
    3 ∉ [1, 2] ∧ 2 ∉ [1, 3] := by decide

#print axioms coverage
#print axioms outsider
end Checkride
