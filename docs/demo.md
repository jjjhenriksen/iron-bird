# Private demo plan — synthetic inputs only

1. Node 24, no installation. Run npm run check for independent package
   launches and tests. Keep the revision and test totals with the recording.
2. Flight: distinguish local date from elapsed time. Reveal both sealed
   reports before challenging the injected objection. Inspect the reopened
   history, changed dependency, blocked runner and both revision outputs.
3. Bench: inspect the interval, disputed pass, fresh S1 observation and
   refused transfer to S2. Never infer fitness, batch acceptance or release.
4. The local bridge in `integration/bridge.mjs` exports
   `collect(board, snapshot, run)`. Its caller supplies a `run` callback
   returning a raw receipt. Pass exact synthetic source
   text. Pin createCheckride policy to its SHA-256 hex digest. Each host run receives taskId, reviewerId, scope, revision, snapshot, SHA-256
   pin. Host must independently enforce a fresh isolated read-only session,
   verify the pin, sanitize findings (id/text) and attach reviewerId, pin,
   revision, fresh, isolated, readOnly, externalSessionId, runId and findings.
   Also return the assigned taskId, peerAccess: "denied", unique SHA-256 denialHash
   and UTC ISO deniedAt from the actual pre-seal peer denial audit (see packages/checkride/README.md).
   Never derive authority from model output. Discard board on any failure.
   Keep original IDs privately at source; compare hashes to host logs.
   A callback alone is not proof of independence. Separately retain student
   direction, implementation run and independently checked pinned rerun.
5. Repeat on authorized PantherClaw. Record a real product change review.
   Capture only the synthetic output, not shell history or host metadata;
   play it back and inspect before retaining privately. No publication.
6. For each issue verify merged SHA, linked PR, checks and acceptance
   evidence on main. Keep unresolved items open. Audit #52 before #12.

## Check the signed runner boundary (current source)

Run `node --test integration/runtime-dispatch.test.mjs` with Node 24.
The [runtime adapter](../integration/runtime-dispatch.mjs) sits above
the raw callback in step 4. The trusted coordinator supplies the runner
and pinned Ed25519 public key to `createRuntimeDispatch({ run, publicKey })`.
Here the runner returns `{ payload, signature }`, not the raw receipt.
The payload is the exact receipt JSON string, including findings.
The adapter verifies the lowercase hex signature over the UTF-8 bytes of
`JSON.stringify(['iron-bird/isolation/v1', taskId, payload])` before parsing.

Reuse the same dispatcher for repeat PR notifications. Keep the project,
board ID and revision stable across deliveries. After validation, the first
delivery reserves that combination. A duplicate returns only
`{ skipped:true, duplicate:true }`, not proof of success. A different snapshot
under the same key fails. Reconcile uncertain runs before explicitly starting
a new board. Reservations last for the dispatcher lifetime only and do not
coordinate multiple processes or survive restarts.

An unsigned response fails. Even a correctly signed second receipt with
invalid isolation evidence prevents collective reveal. The synthetic test
checks authentication and receipt validation, not whether a live host
actually denied peer access. That requires independent host audit evidence.

## Check the exact terminal reply (current source)

From the repository root on Node 24, run
`node --test integration/terminal-evidence.test.mjs`. Expect three passing
tests. Both the reply and the observation are simulated.

- The collector returns the original text when the run, session, completion
  and SHA-256 digest of the UTF-8 reply match.
- Removing the trailing space and line break changes the digest. The
  collector rejects that reply, even though the words look the same.
- An invalid run ID or session key stops the check before either source
  is called.

This checks agreement between two inputs. It does not authenticate the
observer or prove that a live Gateway delivered a reply to anyone.

## Compare a reported pass with Proof (before switching revisions)

On Node 24, from the root of the private checkout containing this command,
run `node demo/handoff.mjs`. The historical playback pin below predates it.
This is a fresh synthetic comparison, not part of the recording.

All three variants report a pass for the same CR-001 revision 2 build.
Proof rejects 405 minutes for A, then passes 225 minutes for both flights
with local day offsets +1 and 0. Remove student direction and even those
correct outputs are blocked before Proof runs. The command demonstrates
the difference; its exit code is not a flight verdict or merge permission.

## Reproduce from a clean private checkout

Keep your current source copy for CR-003. In a separate, disposable
private checkout, reproduce the historical recording. The original CLI revision from
#50 predates playback and the correction handoff. For playback only,
first confirm that `git status --porcelain` prints nothing, then run:

    git switch --detach 393fb7a0cd4bb722438d610969be9f65ea907623
    git rev-parse HEAD
    git status --porcelain

Confirm the exact SHA above and no pending changes. Check
`node -v` (24.x), run `npm run check` and `node demo/run.mjs`.
Run `node demo/run.mjs --jsonl` to inspect the two complete packets;
timestamps, session UUIDs and event IDs change. Compare linked facts,
not UUIDs across runs. Temporary SQLite stores are removed on exit.

Expected: A 405 → 225 and B 225 → 225 minutes, local labels +1 and 0;
the runner-less attempt is blocked. S1 10.01–10.07 mm is inconclusive,
10.02–10.04 mm is accepted for that bore only. Both become stale for
drawing C; S2 requires fresh inspection. The controlled findings do not
count in metrics. These paths have null run IDs and no merge authority.

## Private CLI recording

Run `node demo/playback.mjs` for paced terminal playback or add `--check`
for immediate output. The recording contains only captured stdout from
the synthetic CLI at the revision in demo/recording.json. Timing is for
readability, not original latency. Playback compares a new execution with
the capture before display. A mismatch requires review, not blind refresh.
This is not a recording of live reviewer sessions.

## Check the synthetic correction handoff

Run `node --test integration/handoff.test.mjs` on Node 24. The fixture
reopens the flight history and supplies synthetic direction and build
records. Proof rechecks both outputs. A claimed pass at 405 minutes fails;
a missing direction, changed digest or reused build ID blocks the check.
No student action, host authentication or live rerun is demonstrated.

## CR-003 | Replay the synthetic bridge without Git

Return to your current source copy. The historical playback revision
does not include the bridge. From the root with Node 24, run
`node demo/bridge.mjs`.
No install, Git metadata, network or host required. The command creates a
temporary SQLite history, closes it, reopens it for replay and removes it.
A missing dissent, changed pin, swapped specimen or expired calibration
stops the replay rather than producing a success summary.

On December 16, 2026 (UTC), the noon Black Box decision
`stick-bridge/A/truss-selection` prefers Warren over Pratt. Checkride's
student direction links that forecast to Proof's distinct
`synthetic-stick-bridge/1`, specimen A, glue-1, cured. Checkride event
timestamps reflect replay time, not observation time. FMEA F1's adhesive X
and unknown cure are hypothetical, not A's as-built record. The plan grants
no authority; the disputed finding and dissent remain visible.

The separate 14:00 synthetic observation uses the Proof comparison example:
417 g (treated as an exact fixture value), at least 20 kg for 60 s, no
receipt. The 1,200-cent estimate cannot fill that gap. At 15:00 glue-2
makes reliance on A's load stale for B without changing A. For this example
only, assume fixture revision 1 is calibrated from 10:00 until midnight
UTC (exclusive); this is not a calibration certificate. Neither an ultimate
capacity, a verified joint control, a physical run nor a release follows.

## Judge-operated specimen check

From the repository root run `python3 -m http.server --bind 127.0.0.1 8765`.
Open [the synthetic bench](http://127.0.0.1:8765/demo/revision-navigation/judge.html).
Use Tab and Enter: **Check S1**, **Apply to S2**, **Replay**, **Reset**.
The reading is 10 µm below the limit for S1. Transfer to S2 is refused.
Replay lists both in order. Reset returns focus to Check S1, empties the
list and disables Replay. Now try S2 first: only the refusal should replay.
Reload also starts empty. Stop the local server with Ctrl+C.

[Start](../demo/revision-navigation/judge-start.png) ·
[Replay](../demo/revision-navigation/judge-replay.png) (Chrome 159, 320 × 680).
Local simulation only: no live sandbox, persisted Black Box events, or
physical acceptance. The comparison does not account for uncertainty.
