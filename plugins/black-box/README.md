# Iron Bird Black Box

*Make evidence load-bearing.*

Why did the engineer ask to remeasure S1? Replay the decision and inspect
the alternative they set aside. Supplied events stay transient.

Synthetic example · `iron_bird_history_replay`

## Use and limits

From the Iron Bird checkout run `node plugins/black-box/build.mjs /path/to/new-directory`.
Only the resulting directory is the plugin. It contains the domain modules;
no sibling plugin, shared database or repository is needed at runtime.
Requires Node 24 **with node:sqlite**: even the memory provider imports
DatabaseSync eagerly. Disabling SQLite prevents entry loading. Plain replay opens no database. The host supplies openclaw/plugin-sdk/plugin-entry; no Gateway
compatibility range or live installation is claimed.

In an authorized tool harness invoke `iron_bird_history_replay` with:

```json
{"projectId":"bench","events":[{"schemaVersion":1,"id":"d1","projectId":"bench","revision":"B","actor":"engineer","source":"inspection","timestamp":"2026-12-16T12:00Z","type":"decision","payload":{"text":"Remeasure S1","alternatives":["Accept nominal reading"],"rationale":"Interval overlaps the upper limit."}}]}
```

Read details.events in supplied order. Each supplied replay starts empty. Invalid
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

## Follow a finding and its dissent

Supply at least two events and set `timeline: true` for a text preview.
Without it, multi-event replay returns a count in text. Single decisions
retain their separate rationale view. Omit `timeline` for `compareArchive`
and `savedLaunches`; these operations cannot be combined with a preview.

```json
{"projectId":"bench","timeline":true,"events":[
  {"schemaVersion":1,"id":"f1","projectId":"bench","revision":"B","actor":"inspector","source":"synthetic","timestamp":"2026-12-16T12:00Z","type":"finding","payload":{"text":"Reject S1","injected":false}},
  {"schemaVersion":1,"id":"d1","projectId":"bench","revision":"B","actor":"reviewer","source":"synthetic","timestamp":"2026-12-16T11:59Z","type":"dissent","payload":{"findingId":"f1","text":"The interval crosses the limit. Remeasure."}}
]}
```

The dissent is #2 and points to finding #1, even with the earlier timestamp.
Numbers refer to append positions in this request, not saved records.
The preview shows the first and last three events, marks shortened fields,
and counts skipped events, including dissent, decisions and dispositions.
It quotes the recorded outcome and up to two evidence links per disposition,
counting any remaining links. Read `details.events` for full IDs, rationale,
alternatives and extensions. A missing row is not evidence of agreement;
Black Box does not decide which claim is right.

## Record Review Board launches

On a dedicated host with trusted tool registration and project-restricted
tool access, provision a private rollback-journal database once using
`openBlackBox({path}).close()` from the staged history/index.mjs.
Keep its absolute path, projectId and original fileIdentity (pinArchiveFile
from history/archive-compare.mjs) in host config under archive. Set
archive.recordLaunches to true only to enable recording and reading.
Prevent replacement and journal changes during use. Never repin automatically.

The after_tool_call hook records dispatch outcomes for iron_bird_review_launch
with matching request and result, runId and toolCallId. It stores counts,
revision, scope, snapshot pin and Checkride ID, not replies or raw host IDs.
After restart use iron_bird_history_replay with
`{"projectId":"bench","savedLaunches":true}` for recorded launches in order.
Treat identifiers as untrusted. This is an observer, not a transaction with
dispatch: missed callbacks or hook failures can leave gaps. Monitor host errors.
No sealing, custody guarantee, full lifecycle capture or live qualification.
