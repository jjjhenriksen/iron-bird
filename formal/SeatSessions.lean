/-
Lean 4.36.0: lean formal/SeatSessions.lean
Projection of plugins/review-board/index.mjs at
3409eef9691a059e42d5fef7c5b4d333adf9605d (pairedInputs, verify).
A seat has a first sessionId and zero or more subsequent observations.
Assume nonempty batches per seat, validated fields and an equality-preserving
encoding of session strings. A fresh seen list models one verification Set.
Other checks (keys, runs, prompts, tools) are assumed satisfied.
This is not a JS refinement proof or evidence of distinct host principals.
Compare: node --test plugins/review-board/*.test.mjs
-/
namespace SeatSessions

structure Seat where
  first : Nat
  rest : List Nat

def stable (s : Seat) : Bool := s.rest.all (· == s.first)

def scan (seen : List Nat) : List Seat → Bool
  | [] => true
  | s :: ss => stable s && !(seen.contains s.first) && scan (s.first :: seen) ss

-- A successful scan can extend any duplicate-free prefix without collision.
theorem unique (ss : List Seat) (seen : List Nat) (prior : seen.Nodup)
    (ok : scan seen ss = true) :
    ((ss.map Seat.first).reverse ++ seen).Nodup := by
  induction ss generalizing seen with
  | nil => simpa using prior
  | cons s ss ih =>
    simp [scan] at ok
    have next := ih (s.first :: seen) (List.nodup_cons.mpr ⟨ok.1.2, prior⟩) ok.2
    simpa using next

theorem distinct (ss : List Seat) (ok : scan [] ss = true) :
    (ss.map Seat.first).Nodup := by
  apply (List.reverse_perm _).nodup
  simpa using unique ss [] (by simp) ok

-- Removing the cross-seat check admits a shared ID.
def shared : List Seat := [⟨7, []⟩, ⟨7, []⟩]
example : shared.all stable = true ∧ scan [] shared = false := by decide
-- Conversely, rejecting every repeated event ID is too strong.
example : scan [] [⟨7, [7]⟩, ⟨8, []⟩] = true ∧
    ¬ ([7, 7, 8] : List Nat).Nodup := by decide
example : scan [] [⟨7, [8]⟩] = false := by decide

#print axioms distinct
end SeatSessions
