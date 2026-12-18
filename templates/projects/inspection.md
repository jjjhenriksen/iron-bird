# Synthetic inspection notebook

Run node templates/projects/inspection.mjs from the root with Node 24.
Read the request in the JSON output, then compare the example records in
[the notebook](inspection.mjs). The policy is supplied separately. Integration
names are suggestions, not dependencies.

Drawing B permits 9.95–10.05 mm. The first interval reaches 10.07 mm;
the repeat fits at 10.02–10.04 mm. Only that dimension of S1 is covered.
Request a new observation for S2. This does not release a part or batch.

For a minimal folder, preserve the paths copied in [the test](inspection.test.mjs).
Run node --test templates/projects/inspection.test.mjs to reproduce the file
isolation check. This checks packaging, not a security sandbox.
