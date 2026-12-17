# Midspan service check

Use beamDeflection from ./beam.mjs with the Core revision envelope and the
example in beam.test.mjs. Supply positive downward loadN, spanM, constant
flexural rigidityNm2 and inclusive limitM. The returned sheet records SI
inputs, equations and signed margin (limit minus downward deflection).
Compare unrounded JS numbers; no measurement uncertainty is modeled.

Confirm a slender, simply supported linear elastic beam, small rotations and
one static central point load before use. These assumptions are declared,
not inferred. Excludes shear deformation, self-weight, dynamics and strength.
Run node --test integration/beam.test.mjs for synthetic reference checks.
