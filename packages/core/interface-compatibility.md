# Does the full output range fit?

Run `node --test packages/core/interface-compatibility.test.mjs` from the root.
Synthetic example from packages/core:

```js
import { checkInterface, isCurrentInterface } from './interface-compatibility.mjs'
const base = { schemaVersion: 1, projectId: 'synthetic', revision: 1, min: 0 }
const out = { ...base, id: 'sensor', direction: 'output', max: 3300, unit: 'mV' }
const input = { ...base, id: 'reader', direction: 'input', max: 3.3, unit: 'V' }
const result = checkInterface(out, input)
console.log(result.status) // compatible
const changed = { ...out, revision: 2, max: 5, unit: 'V' }
console.log(isCurrentInterface(result, changed, input)) // false
console.log(checkInterface(changed, input).violations) // ['above maximum']
```

Supply distinct project-local port IDs and revise each changed declaration.
Compare both inclusive limits under the same operating conditions. Unlike a
single interview threshold, this check needs two bounds on each port.
Only V and mV resolve. Supply missing units before relying on a result.
Invalid ranges throw. Scaling preserves the decimal representation of each
JavaScript number, not precision lost before entry.

Recheck saved results against independently supplied current declarations.
A current result can still be unresolved or incompatible. This checks declared
voltage ranges only, not authenticity, wiring, timing, load or physical safety.
