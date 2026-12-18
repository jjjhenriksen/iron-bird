; Track one arbitrary object from its successful issue.
(declare-const active Bool)
(declare-const member Bool)
(declare-const bound Bool)
(declare-const expired Bool)
(declare-const retire Bool)
(declare-const restore Bool)
(define-fun invariant ((a Bool) (m Bool) (b Bool) (e Bool)) Bool
  (and (= m b) (= m (not e)) (=> m a)))
(push)
(assert (not (invariant true true true false)))
(check-sat)
(pop)

(assert (invariant active member bound expired))
(assert (=> retire active))
(assert (=> restore (not active)))
; Neither action: unrelated operations, including fresh issues.
(define-fun a1 () Bool (or restore (and active (not retire))))
(define-fun m1 () Bool (and member (not retire)))
; Deletion iterates membership, not all bindings.
(define-fun b1 () Bool (and bound (not (and retire member))))
(define-fun e1 () Bool (or expired retire))
(push)
(assert (not (invariant a1 m1 b1 e1)))
(check-sat)
(pop)
; Mutant rebinds historical objects on restore.
(define-fun bad () Bool (or restore b1))
(assert (and expired restore bad))
(check-sat)
(get-value (active member bound expired restore b1 bad))
