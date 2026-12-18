# Executed learning and correction coverage

From a clean repository root with Git, Node 24 and writable temp storage:

    node scripts/trace-run.mjs
    node scripts/trace-run.mjs --omit-correction

Save stdout outside the checkout. The first run should exit 0 and cover
all 16 planned tests. The second reruns them, discards one observation
and exits 1: #471 has two passes and one missing result, so remains uncovered.
Exit 2 means blocked (check revision, tooling or mapping).

Review trace-plan.json before running. The plan covers only #447–450
and #471. The reporter matches exact file and top-level test name, not
a file pass or directory count. Every planned case must pass. Missing,
skipped and blocked cases have null lastRunSHA; this is a single batch,
not a historical lookup. Failures retain their execution SHA.
Doubles are declared by the plan, not inferred by the runner. Trust the
local checkout and tools; no authenticated host, formal proof, physical
observation or project-wide completeness is implied.

The ordinary suite also runs the mapped files through the reporter to
detect stale test names. This fixture check does not pin a clean revision
or produce evidence. Use the commands above for a revision-bound report.
