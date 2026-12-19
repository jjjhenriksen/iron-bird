# Independent transfer across two families

Run node --test packs/mastery.test.mjs on Node 24. A synthetic learner
passes A twice and gets a hint on B. Only the first A counts. An independent
pass on unseen C supplies the second evidence link.

Call transferRecord(learnerId, skill, observations) with a complete ordered
history for one stable skill. Supply each pinned rubric attempt, skill,
family, evidenceId, unseen and assisted booleans and passed/failed status.
Use unique attempt and evidence IDs across the history. An assisted or
failed first exposure still consumes the family. Keep excluded rows for
review and start a different skill history if the criterion changes meaning.

The caller supplies trusted family identities, prior exposure, actual help
received and assessed results. The helper neither authenticates those facts
nor grades work. This synthetic rule is not evidence of classroom validity.

## See which pass counts

From the repository root, paste this into Bash or Zsh with Node 24.
No browser or install is needed. The last two rows are alternatives
from the same history, not two tries at C.

```sh
node --input-type=module <<'NODE'
import { createExercise } from './packs/rubric.mjs'
import { transferRecord } from './packs/mastery.mjs'

const teacher = {}
const bench = createExercise('bench', teacher)
const skill = 'measurement-uncertainty'
bench.publish(teacher, [skill])
function pass(family, id, assisted = false) {
  return { attempt: bench.start('demo', id), skill, family, evidenceId: 'result-' + id,
    unseen: id !== 'a2', assisted, status: 'passed' }
}
const history = [pass('A', 'a1'), pass('A', 'a2'), pass('B', 'b1', true)]
function show(label, rows) {
  const result = transferRecord('demo', skill, rows)
  console.log(label, result.mastered ? 'met' : 'locked',
    result.credited.map(row => row.evidenceId).join(', '))
}
show('Before C:', history)
show('Guided C:', [...history, pass('C', 'c1', true)])
show('Independent C:', [...history, pass('C', 'c1')])
NODE
```

Both locked rows show only `result-a1`. Independent C adds `result-c1`.
The difference is help, not whether the answer was right.
