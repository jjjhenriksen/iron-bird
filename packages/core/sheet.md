# Named calculations

Import calculateSheet from ./sheet.mjs. Pass a Core v1 envelope with rows.
Change revision when editing. Recompute from the complete sheet; cached
formula values are ignored. Results retain envelope identity, input units
and formula references. Example rows (synthetic):

    {kind:'input', name:'force', value:12, unit:'N'}
    {kind:'input', name:'arm', value:2, unit:'m'}
    {kind:'formula', name:'moment', left:'force', op:'*', right:'arm', source:'Perpendicular load'}

Expect 24 N·m; at 3 m expect 36 N·m. References can point forward.
Use + or - on matching dimensions, * or / for products and ratios.
Any invalid row aborts evaluation. Inputs: 1, N, m, s, A, K (differences),
V, W, ohm, Pa, N·m, N·m². Output uses N, m, s, A, K and integer powers.
No prefixes, offset conversion, uncertainty propagation or physical validation.
Dimensions cannot distinguish energy from torque. Uses JS floating point.
Run node --test packages/core/sheet.test.mjs from repository root.
