# Carry decisions across revisions

Import lifecycle.json like civil.json in [the starter](README.md) and call
composeProject(policy, lifecycle, civil, education). Read milestones in
need → design → production → operation → maintenance → retirement order,
not by the order in which templates were supplied. Use the decision log
at each step; the prompts do not enforce transitions or authorize work.

Synthetic example: a replacement joint on bridge B2 points back to B1's
production decision. Record maintenance as pending, request reinspection
of B2 and retain B1's observation only with B1. On retirement, record who
retains both histories. Run node --test lifecycle.test.mjs here on Node 24.
