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
from the test plan. A replaced execution invalidates the entire sequence,
even when its session key and marker have not changed. This checks equality,
not the authenticity or atomicity of the underlying observations.
