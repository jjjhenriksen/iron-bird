# Synthetic assembly sequence

Run `node --test packages/core/assembly-order.test.mjs` with Node 24.
Call validateAssembly(designs, savedTraveler, currentPin, events) with
the current release from the trusted caller. The release adds an assembly
array aligned with traveler operations. Each entry declares requires
(distinct earlier one-based step numbers) and hold (boolean). Traveler
order is mandatory, so even an acyclic forward reference is invalid.

Each event names the exact baseline pin, sequence and action. Supply a
complete event for each operation, immediately followed at every hold
(including the last) by a release event with a distinct evidenceId.
Incomplete or inconsistent logs throw; do not proceed on error.
Only the sequence is checked. This does not verify inspection results,
people, release authority, physical work or equipment safety.
