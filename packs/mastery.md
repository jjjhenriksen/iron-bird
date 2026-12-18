# Independent transfer across two families

Run node --test packs/mastery.test.mjs on Node 24. A synthetic learner
passes A twice and gets a hint on B. Only the first A counts. An independent
pass on unseen C supplies the second evidence link.

Call transferRecord(learnerId, skill, observations) with a complete ordered
history for one stable skill. Supply each pinned rubric attempt, skill,
family, evidenceId, unseen and assisted booleans and passed/failed status.
Use unique attempt and evidence IDs across the history. An assisted or
failed first exposure still consumes the family. Keep excluded rows for
review and start a different skill history if the criterion changes meaning.

The caller supplies trusted family identities, prior exposure, actual help
received and assessed results. The helper neither authenticates those facts
nor grades work. This synthetic rule is not evidence of classroom validity.
