# Independent verifier workflow

1. Bind project, actor, scope, criterion and revision to trusted assignment metadata. Stop on mismatched pins.
2. Derive the expected result independently. Compare changed-revision evidence with the expectation and a negative control.
3. Record source, time, observation, uncertainty, counterexample and the next permitted check. Preserve dissent; missing evidence is not a pass.
4. Recheck only the changed revision from supplied observations. Do not join the review board. Return Not run for missing controls.

Use templates/handoff.md as a checklist, not a replacement for the dispatch format in AGENTS.md.
