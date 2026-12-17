# Keep the rubric an attempt started with

Run `node --test packs/rubric.test.mjs` on Node 24. In the synthetic flight
exercise the first attempt requires elapsed minutes. The instructor adds
an explanation of the offset change. Only the second attempt requires it.

```js
import { createExercise } from './packs/rubric.mjs'

const instructor = {}
const flight = createExercise('flight', instructor)
flight.publish(instructor, ['State elapsed minutes'])
flight.start('pilot', 'first')
flight.publish(instructor, ['State elapsed minutes', 'Explain the offset change'])
console.log(flight.start('pilot', 'first').rubric)  // revision 1
console.log(flight.start('pilot', 'second').rubric) // revision 2
```

An attempt ID is unique within an exercise instance. Reuse it to resume;
another learner cannot claim it. Publishing copies and freezes the criteria.
A learner object, even one with an instructor label, cannot publish.

This local model relies on a trusted caller keeping the instructor object
private. It does not authenticate people, persist across restarts or grade
work. No classroom records or live permissions are involved.
