# Iron Bird Formal Workbench

*Make evidence load-bearing.*

Can the guard open while the motor runs? Compare the two finite models and
inspect the shortest path to the fault. Neither model tests hardware.

Synthetic example · `iron_bird_check_interlock`

## Use and limits

From the repository root on Node 24, run
`node plugins/formal-workbench/build.mjs NEW_DIRECTORY` to package the plugin.
Run `node --test plugins/formal-workbench/receipt.test.mjs` for a disposable
build and SDK stub rehearsal. Neither step activates a host.

The only tool, `iron_bird_check_interlock`, accepts {"model":"guarded"} or
{"model":"faulty"}. No supplied programs, graphs, paths or commands.
Starting open/off, close the guard, then start the motor. The guarded model
requires stopping before opening. The faulty control adds one transition:
closed/on → open/on. The check is exhaustive over these finite graphs only.

Details pin revision 1, the SHA-256 of the graph's JSON serialization and
the required BFS 1.0.0 module bytes. Missing or mismatched checker: Not run.
A failed invariant includes the shortest state path. Trust the packaged
entry and local runtime; the digest detects drift, not publisher identity.
No timing, sensor, hardware safety or release claim.

## Offline SMT companion

Run `node NEW_DIRECTORY/dist/smt.mjs guarded` and repeat with `faulty`.
These fixed queries ask whether an open guard and a running motor can
coexist in **one Boolean state**. Expect unsat with the interlock constraint,
sat without it. Unlike BFS, neither query establishes reachability.

Requires a trusted stable Homebrew Z3 4.15.3 installation at the exact
Cellar path and executable SHA-256 in smt.mjs. Keep the installation
unchanged during the check; hashing before launch does not prevent a race.
Missing or mismatched tooling, execution errors and inconclusive responses
return Not run. The required pin is not evidence of successful execution.
No solver is bundled, installed or invoked by the Gateway tool.

## Offline Lean proof

Run `node NEW_DIRECTORY/dist/lean.mjs` without arguments. The fixed
Guard.lean source defines the initial state, atomic transition rules and
theorem together. Its SHA-256 covers all three. Lean must exit cleanly
and report no axioms for guarded. Missing or changed pins mean Not run;
unexpected proof output is Unconfirmed, not a counterexample.

The pinned executable is the macOS arm64 Lean 4.36.0 binary under
`~/.elan/toolchains/leanprover--lean4---v4.36.0/bin/lean`. Trust the
stable local toolchain including libraries; the binary hash does not
authenticate those or prevent replacement during launch. No downloads,
Gateway calls, proof of equivalence to the JS graph or hardware claims.
