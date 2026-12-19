# Iron Bird Continuous Improvement

*Make evidence load-bearing.*

Did the new reviewer get more answers right, or just answer fewer questions?
Compare paired results and count abstentions.

Synthetic example · `iron_bird_compare_trials`

From the repository root on Node.js 24, run
`node --test plugins/continuous-improvement/trial.test.mjs`. This checks a local fixture, not a live host.

## Use and limits

On Node 24 run `node plugins/continuous-improvement/build.mjs NEW_DIRECTORY`.
The standalone package registers only `iron_bird_compare_trials`. No database,
other plugin, promotion or policy grant is needed.

Supply tuning and held-out cases ({id, content}), a rubricPin (SHA-256),
and baseline and candidate runs. Each run needs a distinct revision string,
the same rubricPin, the roster pin frozen by planDisagreements before scoring,
and results ({id, outcome}: correct, wrong or abstain). See trial.test.mjs.
Missing pairs and training overlap stop comparison. Pins check consistency,
not the authenticity of supplied labels or independence of observations.

An abstention counts as zero correct, not a missing row. Compare coverage
and attempted accuracy separately (null if nobody attempted). The conservative
95% interval uses independent paired differences in [-1,1], not two independent
reviewers. On small samples it can cover the entire range. Inspect regressions;
these synthetic results cannot justify live performance or a policy change.
