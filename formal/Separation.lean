import Std

namespace PairedCorrection

def separated {α : Type} (review team : List α) : Prop :=
  review.Nodup ∧ team.Nodup ∧ ∀ r ∈ review, r ∉ team

theorem exact {α : Type} (review team : List α) :
    separated review team ↔ (review ++ team).Nodup := by
  rw [List.nodup_append]
  constructor
  · rintro ⟨hr, ht, apart⟩
    exact ⟨hr, ht, fun r h t g eq => apart r h (eq.symm ▸ g)⟩
  · rintro ⟨hr, ht, apart⟩
    exact ⟨hr, ht, fun r h g => apart r h r g rfl⟩

-- Student 3, builder 4, runner 1: the builder is independent but the runner is not.
theorem builderOnly :
    [1,2].Nodup ∧ [3,4,1].Nodup ∧ 4 ∉ [1,2] ∧ ¬[1,2,3,4,1].Nodup := by decide

-- The host resolves labels 1 and 5 to the same principal.
theorem aliases :
    [1,2,3,4,5].Nodup ∧
    ¬([1,2,3,4,5].map (fun n => n % 4)).Nodup := by decide

#print axioms exact
#print axioms builderOnly
#print axioms aliases
end PairedCorrection
