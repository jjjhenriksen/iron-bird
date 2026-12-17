import Std

namespace Inspection

def inside (lo hi x : Rat) : Prop := lo ≤ x ∧ x ≤ hi

theorem containment (m r lo hi : Rat) (radius : 0 ≤ r) :
    (lo ≤ m - r ∧ m + r ≤ hi) ↔
    ∀ x, inside (m - r) (m + r) x → inside lo hi x := by
  unfold inside
  constructor
  · intro endpoints x bounds
    exact ⟨Rat.le_trans endpoints.1 bounds.1, Rat.le_trans bounds.2 endpoints.2⟩
  · intro all
    have ordered : m - r ≤ m + r := by grind
    exact ⟨(all (m - r) ⟨Rat.le_refl, ordered⟩).1,
           (all (m + r) ⟨ordered, Rat.le_refl⟩).2⟩

-- Hundredths of a millimetre, expressed as exact rational millimetres.
theorem midpointFails :
    inside (995/100) (1005/100) (1004/100) ∧
    inside (1004/100 - 3/100) (1004/100 + 3/100) (1007/100) ∧
    ¬ inside (995/100) (1005/100) (1007/100) := by
  unfold inside
  decide +kernel

#print axioms containment
#print axioms midpointFails
end Inspection
