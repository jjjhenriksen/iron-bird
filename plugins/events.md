# Review Board to Black Box

Call receiveFinding(box, pin, json, quarantine) with a trusted projectId and
revision pin, one JSON finding and a synchronous private rejection sink.
Version 1 requires id, projectId, revision, schemaVersion, source
(iron-bird-review-board), actor, timestamp, type (finding) and payload
(text and boolean injected only). Numeric pins use canonical integer tokens.

The return is delivered, replay or quarantined. Keep rejected { reason, json }
out of accepted history. Storage errors propagate; retry the unchanged event.
Black Box deduplicates by project and event ID, not by network delivery.
This does not authenticate senders or guarantee external side effects.

Run node --test plugins/events.test.mjs on Node 24 for synthetic local replay
across SQLite reopen and negative controls. No Gateway transport is exercised.
