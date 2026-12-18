-- Synthetic only: initially open/off; only the listed atomic transitions.
inductive State where
  | openOff | closedOff | closedOn | openOn

inductive Reach : State → Prop where
  | initial : Reach .openOff
  | close : Reach .openOff → Reach .closedOff
  | start : Reach .closedOff → Reach .closedOn
  | stop : Reach .closedOn → Reach .closedOff
  | release : Reach .closedOff → Reach .openOff

theorem guarded : ¬ Reach .openOn := by
  intro h
  cases h

#print axioms guarded
