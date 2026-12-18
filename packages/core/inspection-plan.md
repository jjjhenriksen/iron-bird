# Critical dimension inspection plan

Run `node --test packages/core/inspection-plan.test.mjs` on Node 24.
Call inspectionPlan(design, critical, assignments) with the complete
critical requirement list from the design, not just assigned dimensions.
Use verification matrix pins. Each assignment supplies design and
requirement pins, matching method, instrument and samplingRule text.

Check uncovered IDs and row gaps. Stale or incomplete mappings do not
provide usable instructions. Ambiguous or foreign input throws.
A planned row says nothing about instrument calibration, sampling
adequacy or actual conformance. The synthetic example is not shop guidance.
