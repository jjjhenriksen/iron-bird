import Std

namespace Invalidation

inductive Reach {α : Type} (edge : α → α → Prop) (seed : α) : α → Prop where
  | start : Reach edge seed seed
  | step {a b} : Reach edge seed a → edge a b → Reach edge seed b

theorem covers {α : Type} {edge : α → α → Prop} {seed node : α}
    (affected : α → Prop) (initial : affected seed)
    (closed : ∀ a b, affected a → edge a b → affected b)
    (path : Reach edge seed node) : affected node := by
  induction path with
  | start => exact initial
  | step _ link ih => exact closed _ _ ih link

def chain (a b : Nat) : Prop := (a = 0 ∧ b = 1) ∨ (a = 1 ∧ b = 2)
def oneHop (n : Nat) : Prop := n = 0 ∨ chain 0 n

theorem oneHopMisses : Reach chain 0 2 ∧ ¬ oneHop 2 := by
  have first : Reach chain 0 1 := .step .start (.inl ⟨rfl, rfl⟩)
  refine ⟨.step first (.inr ⟨rfl, rfl⟩), ?_⟩
  unfold oneHop chain
  decide

#print axioms covers
#print axioms oneHopMisses
end Invalidation
