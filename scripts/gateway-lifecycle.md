# Capture a terminal fingerprint, not a completion

Node 24: `node --test scripts/gateway-lifecycle.test.mjs`. Synthetic only.
This diagnostic never qualifies a dispatch or implements terminalEvent.

The private operator adapter must already have a trusted, one-job terminal
feed. Do not attach a global listener to a shared Gateway. Without scoped
capture and a reliable drain boundary, stop before launch. For each authorized
job create a separate sink before dispatch:

```js
import { captureLifecycle } from './scripts/gateway-lifecycle.mjs'
const sink = captureLifecycle()
// Feed every lifecycle terminal (including errors) from the scoped source
// into sink.observe(event). Do not select a winner or use wait output.
// After the source drains and detaches:
const diagnostic = sink.finish(originalHandle)
```

The sink snapshots immediately, even before acknowledgement. Only one
visible end with explicit stop, matching run and session key and no reported
failure is eligible. Compare its SHA-256 hashes with private launch records
and exact UTF-8 terminal text, including final marker and whitespace. Keep
raw inputs off-repository. Missing or conflicting evidence stays blocked.

A Gateway lifecycle event can also supply the wait snapshot. Observing it
separately is not independent authentication. Session ID is not session key;
turn ID, sequence, controller routing keys and transcript idempotency keys
are not completion IDs. Before using gateway-dispatch.md, independently
establish a genuine completion identity on delivery and audit, plus the
original session key and run identity on both paths. Never copy identifiers
from the query or use these fingerprints as raw adapter inputs.
