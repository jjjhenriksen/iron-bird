# Original-process channel (#33)

A private host primitive, not installed by default. This is not a reviewer
launch, a lifetime owner, or evidence about a model attempt. The unresolved
host requirements in instance-custody.md still apply.

Expected: the first reserved workspace and the second have separate
authenticated OpenShell processes, and each carries the entire store protocol
on its own single SSH connection. A valid new key for a same-name replacement,
a changed generation, a stale frame, an interrupted stream or an uncertain
exit must not count. No dispatch, reconnect, re-provision, or deletion by name
on failure.

## Integration contract

An independent host keeps its create intent, ticket, request digest, immutable
object ID, first ready main-process generation, and the authenticated public
host-key fingerprint. The host must check the request and response, fixed
image, program, hard filesystem policy, disabled providers/network, unique
session scope and review pin. A caller-supplied name or fingerprint is not a
receipt. Use the published OpenShell v0.1.13 CreateSandbox API, a canonical
process with restart never and server-owned ephemeral retention. Pass
/usr/bin/python3 -I -c with original-process.py as the program, then the
unmodified seat-store.py source, synthetic case bytes, ticket and case digest.
Never include secrets, real findings or reviewer markers in those arguments.

connectOriginal takes that trusted receipt (name, instanceId, generation,
key, ticket, pin, absolute OpenShell command and gateway profile), async
observe (fresh Ready identity, same first six fields), and an abort signal.
The optional fourth argument is for isolated unit-test transports only. The
host must never source it, the receipt or observe from an agent or tool call.
The only supported workspace is default. The OpenShell ssh-proxy checks its
own published key; OpenSSH independently checks the original fingerprint via
original-key.mjs. Neither SSH nor the guest retries. A new main process has a
new channel nonce; a reply must also match the request nonce and index.
The host must verify that the lifetime of the initial generation includes
connection establishment. It must reject any restart or ambiguous history.

Only the trusted host passes this channel to createSeatStore. Do not expose a
general shell, store channel or key to an agent. On successful key-checked
disposal the owner calls finish once. A clean process exit is not a deletion
receipt. Require independent explicit absence, matching creation, generation
and deletion journals plus the original inventory. On cancellation or lost
acknowledgement retain the private obligation until reconciled. The guest
has a bounded lifetime. Provisioning failures may leave a retained resource;
never infer removal from time elapsed.

## Checks

Node 24: node --test integration/original-process.test.mjs
Local transport doubles cover key substitution, pre-input generation drift,
failure after send, bad responses, cancellation, closure and exit.
A separate disposable stock-SDK experiment resolved two workspace contexts
with synthetic session keys on an OpenShell 0.1.13 host. Both ran the real
signed store and exited cleanly. This establishes transport behavior only;
it is not proof about a Gateway turn or reviewer isolation before sealing.
