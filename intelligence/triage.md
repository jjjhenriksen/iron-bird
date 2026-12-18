# Sealed disagreement triage

Run `node --test intelligence/triage.test.mjs` on Node 24. The trusted
coordinator owns triageBoard and passes each reviewer only its own task.
Seal findings with unique id, original text, canonical requirement ID and
position (met, unmet or uncertain). Keep the protected roster and any
required receipt pins under host control.

Reveal once after all seals. The summary groups opposite positions by
requirement, retaining uncertainty and dissent in disputed groups. Injected
fixtures are not reviewer votes. An empty queue is not approval. Continue
challenges on the returned coordinator board; no disposition is inferred.
This synthetic in-memory projection does not establish live session isolation.
