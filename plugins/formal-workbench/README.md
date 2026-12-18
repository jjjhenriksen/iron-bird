# Formal Workbench: synthetic guard interlock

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
