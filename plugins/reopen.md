# Reopen a saved calculation

Serialize { sheet, evidence, pluginId, contract } as JSON. Use a Core sheet,
its saved calculateSheet output, the local calculator ID and exact protocol
version. Call reopenCalculation(json, trustedRegistryRoot, load) from reopen.mjs.
The host supplies a synchronous loader returning a sheet calculator.

Display saved.evidence as historical. If recompute is null, show reason and
disable the action. Otherwise call recompute() explicitly; it checks the
registry again and returns separate evidence. On error retain the saved view
and reopen after repairing the registry. Never substitute history for a new run.

Node 24: node --test plugins/reopen.test.mjs. Synthetic local snapshot only.
Matching revision IDs do not authenticate stored data or authorize code.
