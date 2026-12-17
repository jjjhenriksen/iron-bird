# Synthetic bore fixtures

Run `node scripts/fixture.mjs 42 bore/2` on Node 24.
The JSON contains eight invented diameters in micrometres. Version bore/1
omits uncertainty; bore/2 includes it. Neither represents physical evidence.

Import `reuseFixture(saved, 42, 'bore/2')` from fixture.mjs with parsed JSON
and the test's own expected seed and schema, not values taken from the file.
On mismatch regenerate with the CLI. SHA-256 covers compact JSON.stringify
of data in generator order, not the wrapper or newline. It is not a signature.
Keep old schemas stable; add a version for changes to the generation rule.
Run `node --test scripts/fixture.test.mjs` to check the pinned example.
