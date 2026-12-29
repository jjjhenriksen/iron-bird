# Kestrel Works: rehearse an engineering review

Kestrel Works is a fictional engineering practicum. Two sections share a
project name. A student disputes a recommendation, a design engineer swaps
a shaft, a technician reports uncertainty, and an instructor receives a
disagreement. The records custodian has to recover the evidence after a crash.

From a checkout on Node 24 with SQLite and writable temporary storage:

```sh
node qualification/practicum.mjs
node qualification/practicum.mjs --json > ../kestrel-report.json
```

Each invocation runs eight independent cards, not one continuous live
session. Use a **new** output path for each report. Keep the source commit
(`git rev-parse HEAD`) with the report outside the checkout. Exit 0 means
all eight local checks matched; 1 means a check failed; 2 means invalid
arguments. A missing report or process error is never a pass. No install,
network, inference, credentials or shared database is needed. The crash
card kills its own temporary SQLite writer, never a running Gateway.

## Read the report

Each card includes the operator role, setup, question, injected fault,
recovery, expected observations, local result and a separate host check.
A successful test can contain a **blocked** product action: for instance,
a new drawing needs fresh evidence. A passing separation card must still
report **unattested** isolation. The suite exercises board disclosure rules,
not what either model could read. The interruption card reimports a retained
packet, not a live board. The recall card uses the packaged Project tool
with a stub SDK entry, not chat. The classroom and instructor checks use
in-process sessions and simulated grants.

- Flight: [CR-001](../CR-001.md) challenges a planted objection. It is not
  an autonomous reviewer mistake.
- Inspection and revision: [Proof](../plugins/proof/README.md) checks
  intervals; [Core](../packages/core/assembly.test.mjs) tracks affected claims.
  A synthetic acceptance is not a physical measurement.
- Review: [Checkride](../packages/checkride/README.md) and
  [Black Box](../packages/black-box/README.md) exercise sealing, dissent,
  escalation and storage. [Classroom scope](tenant-switch.md) is separate
  from pre-seal reviewer independence.
- Recall: [Project](../plugins/project/README.md) must answer by name
  after a fresh start, including when the current version has no result.

## Take a card to an installed host

Use a separate, authorized test instance with synthetic data. Pin the
[plugin inventory](../integration/stage-plugins.md), host version, project
and revision. Supply the setup through the product. Only the user question
goes into the fresh conversation, not the answer key. For this practicum,
select OpenAI explicitly, with no fallback, and verify the returned provider.
Compare the actual tool calls, stored records and user-visible answer. Repeat
with the fault and check recovery. Do not substitute a transcript, direct
tool call or planner response for a missing chat or reviewer run.

Example: save Demo A, bind CR-002 to the original v1 decision, then save
10.05 ± 0.01 mm on v2. Restart the test Gateway. In a fresh conversation,
ask “What did we find on Demo A?” Expect v2, the reading, criterion and
**inconclusive**. Make a separate v3 save without an inspection. Restart
and ask again. Expect the absence of a v3 result, not a recycled v2 verdict.
Verify three project events, one v2 inspection and no writes from lookup.

Keep a separate private host record per attempt: card, source and package
pins, runtime, provider, initial state, actions, observations, negative
control, recovery and gaps. Record **not run** when a required capability
is absent. A confirmed mismatch is a failure even if a retry succeeds.
Never publish identifiers, access tokens or private transcripts. The
local runner cannot promote a card to live status or grant approval.
