# Ask about the missing interval

Run `node --test packs/hint.test.mjs` on Node 24. The synthetic bench
exercise uses the rubric saved when the attempt began. From the
repository root, paste this into Bash or Zsh:

```sh
node --input-type=module <<'NODE'
import { createExercise } from './packs/rubric.mjs'
import { benchHint } from './packs/hint.mjs'

const instructor = {}
const bench = createExercise('bench', instructor)
bench.publish(instructor, ['measurement-uncertainty'])
bench.start('learner', 'first')
bench.publish(instructor, ['identify-specimen'])

const resumed = bench.start('learner', 'first')
const fresh = bench.start('learner', 'second')
const work = { reading: 10.04 }
function show(label, attempt, submission) {
  const hint = benchHint(attempt, submission)
  console.log(label, 'revision', attempt.rubric.revision, hint?.question ?? 'no hint')
}
show('Resumed:', resumed, work)
show('New:', fresh, work)
show('Updated work:', resumed, { ...work, uncertainty: 0.03 })
NODE
```

The resumed attempt still asks about the interval under revision 1.
The same reading gets no hint under revision 2 because the instructor
now asks about specimen identity. Back on revision 1, supplying uncertainty
also stops the question. In both cases `null` means no missing-uncertainty
hint, not a correct answer. The selector returns only the criterion ID,
pinned revision and question when it offers help.

Use numeric readings and expanded uncertainty in millimetres. Missing,
null or blank uncertainty triggers the question; zero is not missing.
This local selector does not grade, check supplied values for accuracy,
parse prose or consult an answer key.
