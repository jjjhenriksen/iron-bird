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
