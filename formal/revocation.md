# Retirement does not undo revocation

At 4aa8483, administration/tenants.mjs issues a fresh object in both
the tenant membership Map and registry evidence WeakMap. Fix any such
object. After its first retirement it can never resolve evidence again,
even following a valid restore. This is an inductive **model** result.

Run z3 formal/revocation.smt2 (4.15.3): expect unsat for a violation at
issue, unsat for failure to preserve the invariant, then sat for the
mutant. Membership and binding coincide and are exactly the complement
of ever retired since issue. A member requires an active tenant.
Retirement deletes bindings by membership and clears membership.
Restoration enables issuance but does not touch either map. The mutant
instead restores a historical binding: expired=true, b1=false, bad=true.
That state before restoration is reachable by issue then retire.

Assume sequential successful operations, fresh object identity, private
maps, no other map writers and normal JS collection semantics. Other
tenants and new sessions stutter for this object. All three evidence
methods call resolve before reading. This does not prove the JS refines
the model, protect copies already read, or establish live host isolation.

Run node --test formal/revocation.test.mjs (Node 24). Two synthetic
tenants each retire and restore twice, with identical local IDs. After
every prefix of all 70 schedules, check both roles, including all expired
handles. Exact own rows and deliberately substituted active peer handles
guard against vacuous success. Only the in-memory registry is exercised.
