# Ask about the missing interval

Run `node --test packs/hint.test.mjs` on Node 24. The synthetic bench
exercise uses the rubric saved when the attempt began. Try this from the
repository root in a Node module:

```js
import { createExercise } from './packs/rubric.mjs'
import { benchHint } from './packs/hint.mjs'

const instructor = {}
const bench = createExercise('bench', instructor)
bench.publish(instructor, ['measurement-uncertainty'])
const attempt = bench.start('learner', 'first')
console.log(benchHint(attempt, { reading: 10.04 }))
console.log(benchHint(attempt, { reading: 10.04, uncertainty: 0.03 }))
```

The first call asks which interval applies. Only the criterion ID, pinned
revision and question are returned. The second returns `null`: there is
no missing-uncertainty hint, not necessarily a correct solution.

Use numeric readings and expanded uncertainty in millimetres. Missing,
null or blank uncertainty triggers the question; zero is not missing.
This local selector does not grade, check supplied values for accuracy,
parse prose or consult an answer key.
