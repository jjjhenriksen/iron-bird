# From interview answer to draft

Use the [interview worksheet](../../skills/iron-bird-interview/SKILL.md).
Give each answer a stable ID within its project and copy its exact words.
Transcribe the proposed terms separately; do not infer missing units from
the answer. Example from packages/core (synthetic, Node 24):

```js
import { draftRequirement, evaluateDraft } from './interview-requirement.mjs'
const base = { schemaVersion: 1, projectId: 'synthetic', revision: 1 }
const answer = { ...base, id: 'F2:R1', words: 'At 25°C the gap must be at most 5 mm.' }
const scope = { ...base, id: 'C1', quantity: 'gap', unit: 'mm', condition: '25°C' }
const draft = draftRequirement(answer, { ...scope, comparator: '<=', limit: 5 })
console.log([5, 5.1].map(value => evaluateDraft(draft, answer, { ...scope, value })))
// [true, false]
```

Use finite numbers and <, <=, > or >=. Omit unknown terms and inspect
gaps on the incomplete draft. Evaluation throws for missing terms, a changed
answer, a different criterion pin, nonfinite values or mismatched labels.
Units and operating conditions match literally. No conversions or text parsing.

Supply the current answer independently and issue a new criterion revision
when terms change. The caller owns history and revision uniqueness. A true
comparison is neither stakeholder agreement nor evidence of a physical test.
