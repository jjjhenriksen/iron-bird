# Retire a shuttle display

Run `node --test demo/service.test.mjs demo/decommission.test.mjs`.
For one synthetic display, append the first five service decisions, then call
`retireDisplay(box, register, history, serial, at)`. Supply the complete display
revision 1 quarantine register and installation ledger (display-<serial>,
shared integer ticks). Every recorded installation must end by the cutoff.
Unknown disposition history blocks; rejection resolves a hold for disposal,
not reuse. The sixth decision preserves the intervals and dispositions.

The caller supplies trustworthy, complete records. This helper does not
enforce policy on direct Black Box writes or verify physical removal.
