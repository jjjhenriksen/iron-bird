# Test Stand: did a run get recorded?

Use three separate JSON records. A plan identifies the project, revision,
procedure and SHA-256 of the input. Pin the procedure version in its
description. A reference to approval does not establish permission.

    import { planDigest, inspectRun } from './integration/stand.mjs'
    const plan = { project: 'Synthetic wing', revision: 'S1',
      procedure: 'Sweep v1', inputDigest: 'a'.repeat(64) }
    const auth = { planDigest: planDigest(plan), authorizationRef: 'approval-1' }
    console.log(inspectRun(plan, auth)) // result: null
    const receipt = { ...auth, runId: 'sim-1', resultRef: 'table-1' }
    console.log(inspectRun(plan, auth, receipt)) // unverified reference

The example uses a placeholder digest. Supply the original receipt,
never rebuild it from a changed plan. A matching reference is not proof
of execution, authenticity, calibration or a passing result. Nothing
is scheduled, launched, fetched or approved by this comparison.
