# Iron Bird Requirements

*Make evidence load-bearing.*

The design changed. Does the old check still count? Compare the design and
requirement revisions before relying on a passing result.

Synthetic example · `iron_bird_trace_requirement`

## Use and limits

Build on Node 24 from the repository root into a new directory:

    node plugins/requirements/build.mjs "$(mktemp -d)/iron-bird-requirements"
    node --test plugins/requirements/plugin.test.mjs

Use the output, not the source tree. Only the OpenClaw plugin SDK is external.
The tests use a synthetic host and SDK stub, not a Gateway installation.

Supply iron_bird_trace_requirement with one synthetic interview answer, a
complete measurable requirement and method, a design pin, and evidence
records (see plugin.test.mjs). Use [] when no checks exist. Only matching
method and IDs participate. Changed requirement or design revisions move
evidence to stale. Only a nonempty all-pass current set is verified; other
current sets are unresolved. With no current records, inspect stale or
untested and obtain a check against the requested pins before relying on it.

Pins, source correspondence and reported outcomes are caller assertions.
The operation neither authenticates evidence nor approves a draft.

### Compare a sample without adding evidence

For requirement R revision 2 in project fixture (cold startup <= 200 ms),
add this optional field to the trace inputs:

    "sample": {"schemaVersion":1,"projectId":"fixture","id":"R","revision":2,
               "quantity":"startup","condition":"cold","unit":"ms","value":200}

The sample repeats the requirement identity, not a check ID. Its quantity,
condition and unit must match exactly. No conversion or uncertainty analysis
is performed. The comparison meets this inclusive limit but would miss a
strict < 200 limit. Read details.comparison.meetsCriterion separately from
the evidence row: even a matching sample leaves an empty trace untested.
A contrary sample does not override an existing check. Nothing is saved.

### Compare a closed interval

Instead of a sample, supply an interval with the exact requirement pin,
quantity, unit, condition and nested design pin. For example:

    {"schemaVersion":1,"projectId":"fixture","id":"R","revision":2,
     "quantity":"startup","unit":"ms","condition":"cold","lower":199,"upper":201,
     "design":{"schemaVersion":1,"projectId":"fixture","id":"D","revision":3}}

For startup <= 200 ms, [199, 201] is inconclusive. Both endpoints must
meet the criterion for “met”; if neither does, the result is “not met”.
Supply finite ordered bounds, not an inspection verdict. This synthetic
comparison neither verifies the origin of the bounds nor changes evidence.

### Requirements side panel

In a compatible Control UI, choose **Try example**, then **Compare**.
Change the upper bound from 201 to 200 and compare again. The interval
now meets the rule, but evidence remains untested. The panel executes the
same trace function locally with text revision labels, a synthetic answer,
method test and no evidence. Use chat for supplied evidence or numeric pins.
It reads no messages and writes no records. Switching sessions, hiding or
closing the panel clears inputs. Offline browser checks are not host sign-off.

The panel accepts plain decimal values that round-trip as plain decimals
through the numeric tool interface. It rejects precision loss and values
that would display in exponential notation. Portrait: 91843c6:requirements.webp.
