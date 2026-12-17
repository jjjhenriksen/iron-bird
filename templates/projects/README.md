# CR-003: plan a stick bridge project (synthetic)

Read civil.json or education.json directly as a checklist. For a combined
project, pair the truss comparison with the journal rationale, bring the
calculations to critique and link feedback to the revised plan. Keep the
supervised observation request separate from the reflection. Neither is
a test result.

With Node 24, run this from this directory (no Git, plugin or account):

```sh
node --input-type=module <<'JS'
import civil from './civil.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }
import { composeProject } from './index.mjs'
const policy = { review: { distinctPrincipals: true }, physicalRun: false }
console.log(composeProject(policy, civil, education))
JS
```

Pass just one template for standalone use. Each required section maps a
stable lowercase ID to a nonblank suggestion. Integrations are optional.
Identical entries coalesce. Different text under the same section and ID
stops composition: resolve the named disagreement at the source and retry.
Different IDs still need human review for contradictions.

Supply protected policy separately from a trusted source. Its copy takes
precedence over all suggestions. Templates cannot set policy. The caller
must enforce it; this example assigns no principals, runs no integrations
and grants no authority.

## Aerospace: review a simulation envelope

Use aerospace.json alone or combine it with education.json using
composeProject(policy, aerospace, education). For a synthetic cabin sensor
model M1 covering 0–30 °C, draft card S1 at 30 °C. A simulated response
of 2.1 s is a prediction. With no instrument record, observed response
is unknown, not 2.1 s. At 31 °C the model is outside its stated scope.
Ask the student to explain why a smoother plot cannot close either gap.
These are checklist prompts, not runtime enforcement or flight clearance.

## Mechanical: start with a tolerance drawing

Use mechanical.json alone or combine it with education.json. Copy the
template and fill in artifacts.drawing before composition. For example,
synthetic drawing D1 revision B specifies a 10.00 ± 0.05 mm bore.
Specimen S1 reads 10.04 ± 0.03 mm. Under a full-containment rule,
9.95–10.05 mm does not contain 10.01–10.07 mm. The result is inconclusive.
Ask what narrower observation would resolve it and what shaft dimensions
are needed to assess fit. Keep the B record if C arrives; review C separately.

## Electrical: start with a schematic

Use electrical.json alone or with education.json. For the synthetic
Divider B example in integration/multimeter.md, trace TP2 and GND to
their layout locations. Record TP2 relative to GND in DC mV. Ask which
probe orientation the supplied −123.4 mV reading describes. Reversing
the reference changes the sign, not the original notebook record.
If the board revision is missing, leave the layout match open.
This is an offline review, not permission to energize a circuit.

## Software: start without a repository

Use software.json alone or alongside education.json. Start with a local
API description and example inputs. For a synthetic itinerary calculator,
ask whether equivalent UTC and offset timestamps yield the same elapsed
minutes while preserving the original local day labels. If only the API
is available, record source unavailable and tests not run. A later local
archive gets its own digest. No Git URL, account or deployment is needed.

## Robotics: follow a sample through the assembly

Use composeProject(policy, mechanical, electrical, software, robotics)
with the four local JSON templates. For a synthetic encoder, identify the
shaft and positive direction, trace the connector and record the firmware
scale. At 400 counts per revolution, +100 counts represents +90 degrees.
If the API expects radians, identify where the conversion occurs. Keep
the interface question open until the teams agree on a unit and frame.
Record stale-sample handling separately. A desk replay does not authorize
motion or prove that an installed sensor works.
