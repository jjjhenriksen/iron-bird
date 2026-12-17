# Fork a design without editing its source

Synthetic example, Node 24, from packages/core:

```js
import { openDesigns } from './design-fork.mjs'

const a = { projectId: 'synthetic', id: 'A', revision: 1 }
const book = openDesigns([{ ...a, schemaVersion: 1, text: 'Pratt', parent: null }])
const b = book.fork(a, 'B')
const changed = book.edit(b, 'Warren')
const reopened = openDesigns(JSON.parse(book.save()))
console.log(reopened.read(a).text, reopened.read(changed).text) // Pratt Warren
console.log(reopened.read(changed).parent) // synthetic, A, 1
```

The ID names a draft within one project. Fork any existing numeric revision
under an unused name. Edit only the latest revision of that name; each edit
appends a snapshot and retains the original fork pin. Unknown pins throw.
Store the returned JSON yourself. Replay checks order, initial copies and
parent consistency, not authenticity against a rewritten history. Only
design text branches; no evidence, approvals or submission transfer.
