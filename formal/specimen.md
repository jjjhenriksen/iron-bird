# Equal readings do not identify a specimen

Run `z3 formal/specimen.smt2` with Z3 4.15.3. Expect sat, unsat, sat:
a matching observation can pass; distinct specimen keys cannot pass the
identity guard even with equal measurements; dropping only that guard
admits an outsider. The last model has fits true but accepted false.

Assume stable unique specimen keys, one reading per specimen in this
snapshot, nonnegative uncertainty in integer nm, common units, valid
provenance and identical remaining scope. Only the last query fixes
numbers: 10.03 ± 0.01 mm within [9.95,10.05] mm.

At 5a81212 packages/proof/inspection.mjs:13,48–51 checks specimenId
before the interval test at lines 69–74. Run
`node --test packages/proof/inspection.test.mjs`. The equal bore test isolates the ID change. For the mutation
control use inspectionDemo('test').after from packages/proof/index.mjs:
inspect(contract, observation) accepts. Change only observation.specimenId
to S2: blocked. In a temporary export remove specimenId only from the
identity array and repeat the S2 case: accepted. Do not change production.

This checks one implementation path, not equivalence, calibration,
authenticity of physical labels or resistance to forged identifiers.
