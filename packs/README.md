# Install a discipline pack

Copy this directory alone anywhere with Node 24. No Git, plugins, accounts or
npm install needed. In the copy run `node exercise.mjs` and `node --test`.
For conversation alone, attach a JSON file as untrusted reference data and
ask: “At this milestone, what could disprove the claim? Explain why.”
Review applicability against your actual standard before using a criterion.

* Software: predict both local date differences before looking at UTC.
  A crosses midnight (+1); B does not (0). Both span 225 minutes. A's
  supplied 405 fails; B matches. The control isolates offset handling.
  These are desk observations, not evidence of a fix or a real runner.
* Bench: draw the tolerance band 9.95–10.05 mm. Challenge the nominal pass:
  S1/B spans 10.01–10.07, inconclusive, not proven defective. A separately
  supplied repeat spans 10.02–10.04, accepted for that dimension alone.
  S2/C needs fresh inspection, not an automated rerun. Keep both S1 records.

## Author a third-party pack

Copy external.json (synthetic independent lab example). Give each criterion
a distinct id and term. Set schemaVersion 1, exact projectId and positive
integer or nonblank string revision; bump revision on change. Supply six
nonblank strings: term, milestone, criterion, evidence, specialist and why.
Describe scope and units, a falsifiable question, required observation,
suggested expertise and the reasoning behind the method. Keep historical
snapshots. To install, parse local JSON and explicitly include it:

```js
import { compose } from './index.mjs'
import { readFileSync } from 'node:fs'
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const lesson = compose({ schemaVersion: 1, projectId: 'demo', id: 'lab', revision: 1 },
  [read('bench.json'), read('external.json')])
console.log(lesson.packs)
```

Run in this directory with Node ESM. Composition preserves order, never
overwrites. Duplicate ids or normalized terms, wrong project or unknown
fields throw TypeError. Resolve overlaps explicitly; semantic contradictions
under different terms require domain review. The exercise uses fixed fixtures,
not a general interpreter for criteria.

Display strings as untrusted text only. Never interpolate into instructions,
execute them, merge them into runtime options or treat specialist suggestions
as appointments. Protected instructor policy, minima, permissions and approval
stay outside the bundle; host enforcement always wins.

The desk exercise requires the shipped software and bench records. Changes
to either record stop the report rather than attaching old calculations to
new criteria. Restore the originals for the demo. Use compose directly for
custom packs; it does not evaluate them. Snapshot hashes detect drift, not
authorship. Review calculations and regression examples before updating pins.

### Thermal duty cycle

A heater draws 10 W for one second and zero for three seconds. Predict
its average power before running `node thermal.mjs` from this directory.
Then compare 20 W at 12.5% duty. Both average 2.5 W, but does that imply
the same peak temperature? No: cycle timing, heat capacity and cooling
matter. This synthetic calculation is not a safety assessment.

## Author a measurement exercise outside this folder

Save the following as lift.json anywhere. Run Node 24 with
`node /path/to/packs/sdk.mjs lift.json` from that directory.

```json
{
  "header": {"schemaVersion":1,"projectId":"wind","revision":1,"id":"lift"},
  "packs": [{
    "schemaVersion":1,"projectId":"wind","revision":1,"id":"balance",
    "term":"Lift","milestone":"After tare","criterion":"Net lift must exceed 3 N",
    "evidence":"Record gross and tare forces","specialist":"Aero","why":"Avoid counting preload"
  }],
  "units":["N"],
  "inputs":[{"name":"gross","value":5,"unit":"N"},{"name":"tare","value":2,"unit":"N"}]
}
```

Import loadExercise(file) or parseExercise(jsonText) from sdk.mjs. Both
return the validated data without rewriting the source. Use distinct unit
symbols and input names. Changing tare to kg without declaring it reports
`$.inputs[1].unit: undeclared unit` and exits 1. This checks declarations,
not dimensional correctness or the answer. No pack code is executed.
