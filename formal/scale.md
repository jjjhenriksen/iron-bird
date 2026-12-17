# Scaling a closed measurement interval

Run `z3 formal/scale.smt2` with Z3 4.15.3. Expect unsat then sat.
For ordered bounds, nonnegative radius and positive scale, no change
of containment is possible when multiplying midpoint, radius and both
bounds by the same scale. Exact real arithmetic includes all rational
inputs. No offsets, rounding or physical coverage assumptions are modeled.

Counterexample: 0.394 ± 0.002 inches at 25.4 mm/in becomes 10.0076 ±
0.0508 mm. The high endpoint exceeds 10.05 mm. Reusing 0.002 as millimetres
instead gives a false pass against [9.95, 10.05] mm.

At c5c65cd, packages/proof/inspection.mjs toMillimetres converts the
observation; inspect compares endpoints to contract limits already in mm.
The model chooses source bounds whose scaled values equal those limits.
Run `node --test packages/proof/units.test.mjs` for the same witness.
This example does not prove JavaScript equivalence or input accuracy.

The same test file checks 36 synthetic conversions: midpoints 390–398
and radii 0–3 in thousandths of an inch. It computes source endpoints
before converting them using 254 ten-thousandths of a millimetre per
thousandth of an inch. This checks both reported endpoints and acceptance
against the fixed band. Unlike the exact scaling theorem, this is a
bounded check of the implementation.
