# Loaded DC divider

Run `node --test integration/divider.test.mjs` for synthetic examples.
Pass a Core envelope plus supplyV, upperOhm, lowerOhm, loadOhm (positive)
and tolerance (0.05 means ±5%) to loadedDivider in divider.mjs.
The load is across the lower resistor. Supply is ideal and fixed.
Output decreases with upper resistance and increases with either parallel
resistance, so independent component extremes occur at corners. Inspect
nominal and all eight corner sheets for inputs and formula provenance.
minV and maxV are floating-point estimates, not directed-rounding guarantees.
No reactive effects, heating, hardware measurements or certification.
