# CR-001: follow the original dispute through a correction

Run `node --test integration/flight-review.test.mjs` on Node 24. Set
`IRON_BIRD_SDK` to a trusted absolute OpenClaw package root to exercise its
entry helper. The test uses synthetic host callbacks and roles, a staged
Review Board, a separate Node calculation and a private SQLite journal.
It does not authenticate a person, sandbox, launch or runner.

## Trusted coordinator, not a chat tool

1. Pin the UTF-8 bytes of `JSON.stringify(flightReviewSnapshot(projectId))`
   with SHA-256. Use revision 1. Pass `flightDispute: { projectId, checkrideId,
   pin }` only to the private lifecycle of `registerSpecialistCoordinator`,
   with a fresh journal, authorized workspace and expiry. The seeded
   objection to +1 day is injected on that board, not sent to either reviewer.
   The launch tool cannot request the fixture. Do not supply an original
   measurement packet as well.
2. Require the real launch and input checks, both private denials between
   own reads, two seals and confirmed workspace cleanup before reveal.
   Challenge the injected label on the original board as the authenticated
   student, citing both full local timestamps. Keep the actual specialist
   task ID that identified the duration defect. Never rename or infer it.
3. The independent verifier records the revision-1 Proof result in response
   to that challenge and overturns the label objection. Retain actual reviewer
   dissent. Record the same Proof result against the duration finding and
   uphold it. If the review went differently, preserve it as-is. This narrow
   replay profile does not decide outcomes or manufacture a missing step.
4. Retain the original report and its digest separately from Black Box.
   Pin project, review, roster, student, verifier, challenge, duration ID,
   snapshot digest and launch start time independently. Check
   `checkFlightReview(report,pins,archive)` for `awaiting-direction`.
   A challenge, a reopened report or a model response is not direction.
5. After actual direction and a separate build, call `flightRerunInputs`
   with the same three arguments plus the independently authorized correction
   pins, direction and build. Verify the bytes against the reviewed SHA-256
   before any runner starts. Only the two test inputs go to the runner.
   The coordinator authenticates principals and resolves aliases; the
   comparator can check only exact identities and links.
6. Retain the expected full archive digest outside the journal. Append the
   three linked evidence records as one Black Box batch. On recovery,
   compare the reopened export using `checkFlightReview(report,pins,archive,
   correction)`. The original failure becomes stale, A changes from 405 to
   225 minutes and B stays 225. Local day offsets remain 1 and 0. A wrong
   result fails; missing or inconsistent records block. No replay restores
   board authority or approves a merge.

See the test for exact receipt shapes and rejection controls. Neither the
ordinary entry nor the experimental connected launcher opts into this
host-only exercise by default.

## Packaged connected path

Run `node --test integration/connected-flight.test.mjs` on Node 24 with
Python 3 and OpenSSL 3. This uses a simulated SDK, Gateway, lifetime owner
and actors, the actual qualification build, signed store program and SQLite.
It does not run a model or prove live isolation. See
[instance custody](instance-custody.md) for prerequisites.

In a trusted, isolated driver, build with `--qualification`. Pin the exact
562 bytes for `synthetic-flight` above (scope CR-001, revision 1, systems
and safety, minimum 2). SHA-256:
`41ef098faf172b04b12c2f42da267fac30bc945a550c4168d1e0498f36094507`.
Before the default entry registers, call the staged module's
`const finish = prepareFlightReview(api, checkrideId)` with the same API
object and a fresh ID. This is a private driver function, not a tool,
configuration flag or stock host capability. Missing host ownership blocks
dispatch. Use the normal plan, launch and challenge tools. Only after both
seals and cleanup does the response show the separate injected exercise.
This narrow profile accepts one owner challenge to the label, on the
original session. A changed session, copied journal row or duplicate
delivery cannot grant verification authority.

Within the original five-minute lifetime, after separately authenticating
the verifier and any dissenting reviewer, call `finish(challengeId, respond)`.
The synchronous callback receives only evidence, verify and dissent
operations. Submit real observations, not prescribed outcomes. Return
nothing. The handoff closes even on callback failure; no automatic retry.
Reset, deletion or shutdown revokes access. The returned report, archive,
student and issuedAt are inputs to the private check in step 4, not a pass
or a direction. Compare the reopened original Black Box export before
continuing. Missing or contrary evidence must remain visible as such.

### Isolated request evidence (private qualification experiment, #467)

An in-process driver can select transport `isolated` on the test executor.
This does not select a new provider. The outer test harness owns the original
workspace; only the reviewer utility route supplies text. The isolated path
never calls the fixture sender and never treats a hash of its own SDK arguments
as proof of what reached the provider. Model, account and agent overrides
must remain off. No fallback, extra history, tools or unobserved input.

`reviewCompletionObserver` is a proposed host capability, **not** a stock SDK
field. Missing support must block plan readiness and launch at
`native-request-receipt`, before creating a store, journal or model call.
It cannot be supplied by launch data, configuration or the transport. A
trusted host would have to bind a native receipt to the exact SDK result
object, return it once and attest the original prepared backend and live run.
Even a successful synthetic test does not authenticate a student decision,
qualify a live board or authorize deployment.

### Explicit direction in the disposable qualification driver (#46)

Only the synthetic CR-001 driver may opt in by calling
prepareFlightDirection(api, dispatch) after prepareFlightReview and before
registration. The ordinary build cannot opt in. The host verifies the
original report with checkFlightReview and pins the implementation and
independent runner separately. A challenge, even a valid one, starts no work.

The original owner calls iron_bird_review_direct with projectId, checkrideId,
challengeId, upheld findingId, dispositionId, original pin, revision 2 and
action correct-duration. The original board must still be present, within
its five minutes, with an unchanged journal. The tool derives the student
from the same owner and workspace, never from arguments. The synchronous
dispatch callback must return true to acknowledge the single direction.
An exception or lost acknowledgement cannot be retried. Direction is not
evidence of implementation, rerun, acceptance or merge. A scripted operator
in a test is not a live student's decision.

### Recovering the fixed CR-001 rerun (#46)

Use only in a private, owner-controlled directory with the canonical absolute
path to the original single-board SQLite file (0600, directory 0700). Keep
that path and the process admission record stable. Never move, copy or
discard state to retry. This helper is neither a model tool nor an identity
service. The host must authenticate and independently retain the direction,
build, runner, and original review; a journal row cannot grant admission.

1. Only after separate direction and build, supply those facts as
   {report,pins,direction,build,correction} (no final archive hash yet).
   startDirectedFlight(path,facts,assertCurrent) requires a synchronous
   positive authority check of the same binding before reservation, before
   starting a separate Node process and after its exit. Only the reviewed
   program (77d5a378…26e92) and stripped case inputs are sent, not student
   code. One exclusive .started file guards this board. An uncertain
   start or absent externally retained commitment needs reconciliation,
   never automatic execution or a new journal.
2. Retain the returned commitment and archiveSha256 outside Black Box in
   trusted coordinator storage before acknowledging the launch. Do not
   reconstruct these values from the .result file on restart.
3. recoverDirectedFlight(path,facts,retained) checks original file identity,
   both sidecars, the external pins and the entire nine-event prefix. It
   commits all three records or none, then reopens and verifies the archive.
   Repeating recovery after a lost acknowledgement appends zero rows. A
   partial, changed or unrelated journal cannot be filled in. No code is
   rerun. A verified replay still reports authenticated:false and grants no
   authority. This covers process interruption, not host or storage loss.
