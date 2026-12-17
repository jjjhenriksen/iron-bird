; One fixed work item, trusted identity directory, distinct role sessions.
(set-logic QF_UF)
(declare-sort Actor 0)
(declare-sort Principal 0)
(declare-fun principal (Actor) Principal)
(declare-const designer Actor)
(declare-const releaser Actor)
(declare-const authorized Bool)
(define-fun rolesOnly () Bool (and authorized (distinct designer releaser)))
(define-fun independent () Bool
  (distinct (principal designer) (principal releaser)))
(define-fun permitted () Bool (and rolesOnly independent))
; Positive control: an otherwise authorized independent release is possible.
(push)
(assert permitted)
(check-sat)
(pop)
; Independence alone must not grant release authority.
(push)
(assert independent)
(assert (not authorized))
(assert permitted)
(check-sat)
(pop)
; Two role assignments resolve to one principal.
(assert (= (principal designer) (principal releaser)))
(push)
(assert permitted)
(check-sat)
(pop)
; Remove just the principal comparison.
(assert rolesOnly)
(check-sat)
(get-value (designer releaser (principal designer) (principal releaser) rolesOnly permitted))
