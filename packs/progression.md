# Flight practice: unlock the offset case

Run `node packs/progression.mjs` with Node 24. The synthetic journey
starts with flight B: calculate elapsed minutes using two UTC timestamps.
A failed attempt and a pass on another exercise leave B on offer. Once B
passes, stage two offers flight A: account for a date and offset change.

Each CLI step includes the synthetic `outcomes` it used. Compare `retry`
with `next`: the pass for `other` leaves B on offer. Only the added B
pass unlocks A. To replay from the parsed JSON, call
`offerFlight(next.prerequisite.learnerId, next.outcomes.slice(0, -1))`.
Removing that last pass brings back B. Only the CLI adds this history.

Call `offerFlight('pilot', outcomes)` from `progression.mjs` with an array
of supplied exercise outcomes. This single record unlocks stage two:

```json
{"learnerId":"pilot","projectId":"demo","revision":1,"exerciseId":"B","status":"passed"}
```

All fields must match on one record. A pass stays earned for that revision;
order and attempt counts do not matter. The stock report's matched example
is not a learner pass. The returned prerequisite identifies the required
outcome scope; the exercise contains the question, not the answer.

Run `node --test packs/progression.test.mjs` for the controls. This local
selector trusts supplied synthetic outcomes. It does not assess answers,
authenticate learners, persist progress or grant access.
