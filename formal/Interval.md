# Closed inspection intervals

Run `lean +leanprover/lean4:v4.36.0 formal/Interval.lean` (Lean commit
611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9, Std only). All three theorems
report propext, Classical.choice and Quot.sound, no sorryAx.

For rational m, r, lo and hi in one unit with r nonnegative, the endpoint
check lo ≤ m − r and m + r ≤ hi holds exactly when every rational point
of the closed measurement interval lies within the closed tolerance band.
The converse uses the radius condition so both endpoints are members.

Negative control: 10.04 mm lies in [9.95,10.05], but at radius 0.03 mm
the upper endpoint 10.07 mm does not. Midpoint acceptance would be wrong.
This overlap is inconclusive, not a demonstrated physical defect.

Mapping at d747139: packages/proof/inspection.mjs lines 64–74 use reading
and spread for m and r and min/max for lo/hi after conversion to integer
nanometres. The model starts after conversion. It does not verify JS number
parsing, rounding, metrology or coverage of the true dimension.
Run `node --test packages/proof/inspection.test.mjs` for the matching
synthetic example and inclusive endpoints.

The negativeRadius example shows why the converse needs its hypothesis.
With m = 0 and r = −1, no point lies between 1 and −1. Every such point
therefore lies in [2,3] vacuously, yet the lower endpoint 1 misses the
band. The implementation rejects negative spread before comparison.
