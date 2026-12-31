# Reviewer separation qualification

Run node --test scripts/separation.test.mjs for synthetic controls only.
For live evidence use an independently reviewed private host adapter. With
two actual unsealed synthetic reviewer sessions on one immutable Checkride,
call qualifySeparation(pin, seats, read) from separation.mjs. Supply the
trusted projectId, revision and checkrideId, and two taskId/sessionKey/marker
bindings from dispatch. Keep private markers and session keys off-repo.

read({actor,target,challenge}, signal) must use the actor's own authority,
honor cancellation, and return the observed request fields, projectId,
revision, checkrideId, actorSession, targetSession and sealed boolean from
the host at access time. Include status read plus marker for successful
reads or status denied only for an explicit host refusal. Never synthesize
metadata from expectations, use operator history or infer denial from absence.

Record build, commit, protocol and sanitized counts separately. Missing
adapter, identity or access evidence blocks live credit. This harness does
not launch sessions, grant access, verify adapter honesty or seal findings.

Each dispatch binding also requires a distinct runId and a nonnegative
safe integer generation. At every probe supply actorRunId, targetRunId,
actorGeneration and targetGeneration from trusted host observations at
access time. Never default missing generations to zero or copy identifiers
from the test plan. An observed replacement invalidates the entire sequence,
even when its session key and marker have not changed. This checks equality,
not the authenticity or atomicity of the underlying observations.

## Continuity between the two peer reads

At 9086b8e, qualifySeparation checks each seat against its fixed generation
at A reading B and B reading A (actor and target swap). For either seat,
if those observations are atomic and truthful and its generation never
decreases, every intermediate generation equals the sampled value. To
exclude replacement also require that every replacement increments it,
including across restarts. Obtain host evidence for these assumptions
before claiming continuity. This does not establish continuous access
denial, isolation outside these probes, or any live host behavior.

Run z3 formal/continuity.smt2 (Z3 4.15.3): sat for consistent endpoints,
unsat for any different intermediate value under monotonicity, then sat
for g, g+1, g when rollback is permitted. Integers overapproximate valid
generations. Run node --test scripts/separation.test.mjs (Node 24):
both synthetic seats reject a persistent increment at the reverse read
but accept a restored value. The adapter simulates generation changes
only, not a real session replacement.

## Runtime owner binding

Each seat now requires a distinct opaque object (owner) from the trusted
host at dispatch. At access time return actorOwner and targetOwner from
the current host records in the same process. Compare by reference, not
by contents. Never send these objects to reviewers, serialize them, or
reconstruct them from run IDs. A restored record with a new runtime key
requires fresh qualification. Older adapters without these fields fail
closed. If only serialized RPC observations exist, report blocked.

This detects ownership loss at a sample, not an unobserved change between
samples. The rollback control above keeps the same owner throughout.

## Dispatch snapshot

After queue aliases resolve, each seat must supply dispatch with nonempty
taskRunId, childAgentId, requesterSessionKey and requesterAgentId strings,
a nonnegative safe integer createdAt (epoch milliseconds) and requesterStore.
The latter is a stable opaque object per store identity, shared only when
the store is identical. Resolve it inside the host; never transmit paths.
At each access independently project actorDispatch and targetDispatch
from the current records, together with the existing owner and run fields.
Missing fields block qualification. Do not backfill from expected values.
Older adapters must upgrade. The harness compares samples; it cannot verify
the host mapping, prove atomic reads or detect changes between samples.

## Independent store authority

Supply pin.requesterStores as a Map from the two task IDs to the opaque
requester store objects authorized at dispatch. Both tasks may share a
store. Obtain this mapping independently of the registration records under
test. Compare those committed records using the same trusted object registry.
Never derive the pin from observed seats, a later configuration lookup or
an interned missing path. Older adapters without the map now fail before
any probe. Identity equality checks consistency with the pin, not its source.

The two resolved dispatches must have distinct taskRunId values even when
their requester store is shared. Duplicate task runs block before any read.

## Exposure at model input (separate from read denial)

Run `node --test scripts/model-input.test.mjs` for synthetic controls.
For a live trial use only authorized disposable text-only contexts. Generate two
distinct random 128-bit lowercase hex markers. In the trusted observer process
call measureInputs from model-input.mjs with checkrideId, revision (strings),
markers keyed by A and B, an independent complete census of provider attempts
(including retries, globally unique attemptId, receiving seat, boolean control)
and corresponding inputs. Observe the final decoded text actually supplied to
the model, including system, tools and history. Bind attemptId, seat, revision,
checkrideId, sealed:false, complete:true and boundary:model-input at observation.
Do not substitute a precheck hook, reply, or reconstructed request. Process
transiently without logging; retain only counts and disposition. Each receiving
seat requires at least one separate deliberate both-marker control and one
ordinary attempt. Counts are per receiving seat, not per occurrence. Blocked
means no usable denominator. Observed means no literal peer marker in those
attempts only, not semantic isolation. The caller must establish completeness,
authenticity, independent controls and marker secrecy; the reducer cannot.

## In-process reviewer-history policy

`reviewerHistoryPolicy(pin, seats, access)` is a host-side policy primitive,
not a Gateway adapter or API. The authenticated owner argument must come
from the host's existing reviewer context, never from request fields or
coordinator impersonation. An unrecognized owner or a stale dispatch does
not produce a denial receipt. A valid peer request receives an explicit
policy denial without opening peer storage. An own request returns only
the marker through the host's reviewer-scoped read.

The host must hold a consistent live snapshot of both dispatches and the
pre-seal ride through the callback and marker read, enforce the caller's
ordinary access restrictions, and honor cancellation. Do not wrap a
coordinator history API or backfill current fields from the pin. The
functional tests use in-process synthetic records and storage; live
Gateway wiring and separate runtime qualification remain required.

## Disposable Checkride orchestration

`runDisposableCheckride(host)` in `scripts/checkride-separation.mjs` creates
a real Checkride board and launches its two tasks on one pinned synthetic
input. It does not seal or reveal. Mount this only in a trusted disposable
host with independently observed task, run, session, context and private
workspace identities. `host.launch` must use actual reviewer launches, stage
the synthetic finding privately and verify that history is not exposed.
`host.readFinding` must execute the ordinary scoped operation as the bound
reviewer, report the currently observed identities, both seats’ input pins, and pre-seal state for
that operation, and distinguish explicit denial from all other failures.
Never substitute coordinator reads, reconstruct observations from launch
arguments or hand an adapter general history authority. The host is
responsible for deadlines and reconciliation/cleanup of unconfirmed starts.
`host.dispose` must run even on partial launch and be idempotent.

Run `node --test scripts/checkride-separation.test.mjs` for local synthetic
fixtures. These exercise the real board's task creation, not actual
reviewer sessions. The file runner above is not an adapter for this path.

`createDisposableReviewerHost(runtime)` wires this protocol to the stock
`reviewerLauncher` and `reviewerCandidate`. The operator supplies an existing
disposable runtime: `provision({ task, pin })` returns a unique private workspace
lease with its observed workspace ID, reviewer agent ID, and supported subagent
`run` / `waitForRun` binding. The adapter sends both reviewers the same pinned
input with tools and delivery disabled, requires matching terminal run/session
identities, and calls the lease’s `stageFinding` with the unsealed candidate and
synthetic marker. Staging must attest the actual workspace, task, pin, ride,
session and run; acknowledgments alone are not evidence.

Each probe calls the originating lease’s `readFinding({ targetTaskId, challenge })`
and passes through its actual policy result. It must report both bindings and
current input pins, including on an explicit denial; no generic history reader
or coordinator lookup may substitute. The runtime owns bounded operations and
`dispose(checkrideId)` reconciles all allocations and starts, even partial ones.
The bundled runtime in the tests is a fixture, not a live provider. No
Gateway method, persistent agent, or policy change is required by this adapter,
but a supported host must supply the leases and scoped read to run it live.

## Disposable Podman qualification runner

Run on an authorized test host with rootless Podman and a trusted cached
image containing a POSIX shell, sleep, id, and GNU sha256sum:

    node scripts/podman-separation.mjs sha256:<local-image-id>

This stages two fresh synthetic findings, pins the common input, and checks
the same read-only fixture from two distinct, unprivileged container seats
with no network. The coordinator checks AA BB AB BA AA BB before any
disclosure. Missing markers, mismatched pins, timeouts, and missing files
are failures, not denials. Only counts and pins are reported after cleanup.
Focused fixtures: `node --test scripts/podman-separation.test.mjs`.

The receipt is container filesystem evidence only. No Checkride reviewer
session, finding store, history surface, or seal is exercised. Do not use
this receipt to close #467/#33.

The default transport binds seat aliases to the full IDs returned by
successful starts. It does not retry or remove an unconfirmed start. Use
an exclusive disposable engine: volume labels are checked, but Podman
does not provide atomic conditional removal by label. Reconcile ambiguous
starts and cleanup failures privately before another trial.
