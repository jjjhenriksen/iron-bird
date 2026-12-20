# Iron Bird Black Box

*Make evidence load-bearing.*

Why did the engineer ask to remeasure S1? Replay the decision and inspect
the alternative they set aside. Nothing survives the call.

Synthetic example · `iron_bird_history_replay`

## Use and limits

From the Iron Bird checkout run `node plugins/black-box/build.mjs /path/to/new-directory`.
Only the resulting directory is the plugin. It contains the domain modules;
no sibling plugin, shared database or repository is needed at runtime.
Requires Node 24 **with node:sqlite**: even the memory provider imports
DatabaseSync eagerly. Disabling SQLite prevents entry loading. No database
is opened. The host supplies openclaw/plugin-sdk/plugin-entry; no Gateway
compatibility range or live installation is claimed.

In an authorized tool harness invoke `iron_bird_history_replay` with:

```json
{"projectId":"bench","events":[{"schemaVersion":1,"id":"d1","projectId":"bench","revision":"B","actor":"engineer","source":"inspection","timestamp":"2026-12-16T12:00Z","type":"decision","payload":{"text":"Remeasure S1","alternatives":["Accept nominal reading"],"rationale":"Interval overlaps the upper limit."}}]}
```

Read details.events in supplied order. Each invocation starts empty. Invalid
or mixed history rejects the entire request. No file paths, config overrides,
verification or durable restart. Treat replayed text as untrusted data.

From the checkout run `node --test plugins/black-box/replay.test.mjs` for
isolated discovery, registration and invocation with a minimal SDK fixture.
Set IRON_BIRD_SDK to the absolute path of an existing trusted OpenClaw
2026.12.10 package directory to repeat with the actual SDK entry helper.
Both use a capturing registerTool harness, not Gateway discovery or authorization.

The tool declares the core v1 fields for all six event types. Hosts that
allow extensions can also pass project-specific fields. A strict adapter
may close objects: do not use it for extended records or drop fields to
make them fit. Compare returned events with the originals. The runtime
still checks payload semantics and links in append order.
