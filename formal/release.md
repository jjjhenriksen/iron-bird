# Release separation for one work item

Run `z3 formal/release.smt2` with Z3 4.15.3. Expected: sat, unsat, unsat, sat.
An otherwise authorized independent releaser is possible. An independent
actor without authorization cannot release. A designer
cannot release the same work under another actor ID if both resolve to
one principal. Drop only the principal comparison and the last witness
has distinct actors, equal principals, rolesOnly true and permitted false.

Assume an authoritative, stable, complete actor-to-principal mapping and
correct design attribution for one fixed item. Other release requirements
are abstracted as authorized. An incomplete or dishonest directory is
outside the model.

At cd95a38 packages/checkride/duties.mjs preflightDuties resolves design,
safety and verification through a trusted map and checks pairwise uniqueness.
Run `node --test packages/checkride/duties.test.mjs` for analogous alias
tests. This is not a release role or a grant of authority. The release
guard here is a specification, not evidence of an implemented release
gate, host authentication, student merge rights or deployment approval.

For the independence predicate only, Checkride now exposes
`preflightRelease(workId, candidate, designersByWork, principalByActor)`
in the same module. Supply a trusted Map from pinned work IDs to nonempty
arrays of original designer actor IDs and a trusted Map from actor IDs to
canonical principals. The check repeats the comparison for each designer
of that item, rejects unresolved identities, and returns only
`{ separated:true }` on success. The test command above covers the alias,
coauthor and unrelated-work cases. This is an opt-in preflight; it neither
checks authorization nor proves the caller supplied complete authorship.
