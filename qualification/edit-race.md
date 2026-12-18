# Two edits from the same base

Run `node --test qualification/edit-race.test.mjs` with Node 24. Two worker
clients each receive A1 and prepare different spans. A readiness barrier
holds both proposals before the test releases them in a specified order.
One shared Core history accepts the first as A2 and must reject the stale
proposal with an invalid revision error. Reopen and check both snapshots.
Reverse the order so each editor wins once.

The negative control replaces the history with the second editor's valid
but stale save. The comparison must detect the lost first edit. This is
a deterministic interleaving at one synchronous writer, not protection
against two independent files, browser tabs or distributed database writes.
The harness checks the conflict; it does not implement a merge or retry.
