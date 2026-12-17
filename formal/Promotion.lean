import Std

namespace Promotion

structure Protected where
  evaluation : Nat
  permissions : Nat
  policy : Nat

structure State where
  controls : Protected
  recommendations : List Nat

def step (s : State) (candidate : Option Nat) : State :=
  match candidate with
  | none => s
  | some id => { s with recommendations := id :: s.recommendations }

theorem preserved (s : State) (decisions : List (Option Nat)) :
    (decisions.foldl step s).controls = s.controls := by
  induction decisions generalizing s with
  | nil => rfl
  | cons d ds ih =>
    rw [List.foldl_cons, ih]
    cases d <;> rfl

-- Preservation alone would also hold if every decision were ignored.
theorem recordsEligible (s : State) (id : Nat) :
    (step s (some id)).recommendations = id :: s.recommendations := rfl

def mutant (s : State) (d : Option Nat) : State :=
  match d with
  | none => s
  | some id => { step s d with controls := { s.controls with policy := id } }

def initial : State := ⟨⟨1, 2, 3⟩, []⟩

theorem writeFails :
    ([some 4].foldl mutant initial).controls ≠ initial.controls := by
  intro eq
  have bad : (4 : Nat) = 3 := congrArg Protected.policy eq
  contradiction

#print axioms recordsEligible
#print axioms preserved
#print axioms writeFails
end Promotion
