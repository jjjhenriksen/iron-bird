import Std

namespace Disposition

inductive Outcome where
  | upheld | overturned | unknown | inconclusive | disputed | stale | blocked | conditional
  deriving DecidableEq

open Outcome

def unresolved : Outcome → Bool
  | unknown | inconclusive | disputed | stale | blocked | conditional => true
  | upheld | overturned => false

-- A resolved finding is not itself affirmative project evidence.
def permits (o : Outcome) (independentPass : Bool) : Bool :=
  match o with
  | upheld | overturned => independentPass
  | _ => false

def Safe (rule : Outcome → Bool → Bool) : Prop :=
  ∀ o evidence, unresolved o = true → rule o evidence = false

theorem noUnresolvedPass : Safe permits := by
  intro o evidence
  cases o <;> decide +revert

-- State the entire policy independently of the unresolved classifier.
theorem permitsExactly (o : Outcome) (evidence : Bool) :
    permits o evidence = true ↔ (o = upheld ∨ o = overturned) ∧ evidence = true := by
  cases o <;> cases evidence <;> decide

theorem positive : permits overturned true = true := rfl

def mutant (o : Outcome) (evidence : Bool) : Bool :=
  if o = stale then true else permits o evidence

theorem staleWitness : ¬ Safe mutant := by
  intro safe
  have impossible : true = false := safe stale false rfl
  contradiction

#print axioms noUnresolvedPass
#print axioms permitsExactly
#print axioms staleWitness
end Disposition
