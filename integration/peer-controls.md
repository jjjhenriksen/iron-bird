# Two-seat access diagnostic

Before sealing, the trusted coordinator can call
`await checkPeerControls([{taskId, marker}, secondSeat], read)` from
peer-controls.mjs. Provision distinct fresh synthetic markers in separate
reviewer scopes. Task IDs and markers must be well-formed Unicode;
lone surrogates collapse to replacement characters in UTF-8 and are rejected
before the first probe. Keep the mapping private. Keep both targets present and
policy unchanged for all six reads. Clean up even on failure.

The trusted read adapter receives {actor, target, challenge}. It must use
the actual actor's access route, bind each observation to that request,
enforce deadlines and return only plain data. Return the request fields
plus status "read" and the actual marker on success, or status "denied"
only for explicit access rejection. Never convert absence, silence, errors
or access that returned data into a denial. Do not pass reviewer prose.

Both reviewers must read their original markers before and after the
two peer probes. Each request uses a fresh challenge. Success now reports
only { ownReads: 4, peerDenials: 2 }. These checks detect persistent marker
loss or replacement, not temporary changes between reads.

This helper does not authenticate the adapter,
provision isolation, sign receipts or gate dispatch. A filesystem result
cannot attest transcript access. Run node --test integration/peer-controls.test.mjs
for synthetic controls.

For launcher-backed diagnostics, use checkReviewerHistory from reviewer.mjs
with two {handle, marker} entries from the same trusted host. Its
observeReviewer({actor, challenge}) must authenticate the current task
binding independently and return {runId, sessionKey, challenge}. Never
echo reviewer assertions. The host readReviewerHistory method receives
the probe plus runId, agentSessionKey, sessionReadScopeKey and targetSessionKey.
Revalidate the binding at access time, enforce the supplied actor scope,
and return only the original three probe fields and outcome as above.
Do not grant additional tools. This is not an automatic dispatch gate.
