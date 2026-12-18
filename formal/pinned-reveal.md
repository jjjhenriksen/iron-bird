# Pinned disclosure with wrong-task deliveries

Source revision faa69cec5c03223754bf0c4d9818930b69a3fa00:
formal/Reveal.tla (Init, Deliver, Open, Safe), formal/Reveal2.cfg and
packages/checkride/index.mjs (15–30 receipt checks, 34–68 setup and
collection, 96–120 seal and reveal), packages/checkride/policy.mjs (admit).

For every permutation of AABBabR, R succeeds iff both uppercase letters
occur before R. It then returns exactly the two uppercase findings with
matching actors, text and session IDs, in either order. Otherwise R throws
missing seals. There are 7!/(2!2!) = 1260 schedules. Of the 30 relative
orders of AABBR, 10 lack A or lack B before R in each respective case,
and 6 lack both. Thus (30 - 10 - 10 + 6) × 42 = 672 disclosures.

Each fresh pinned board has no injected findings. Assume synchronous calls,
distinct generated sessions, a nondecreasing clock and synthetic, distinct
audit hashes per seat. Uppercase calls use matching receipts and identical
retries. Each maps to Deliver: pending is two minus occurrences per seat;
the first seal adds the seat, duplicates and late calls throw without adding
one. Lowercase calls submit distinguishable findings with the peer task ID
in an otherwise matching receipt. Erase these rejected calls and unsuccessful
R from the model trace; successful R maps to Open. The checker also tests
refusal reasons in phase, duplicate, then receipt order. It observes calls
and returned data, not internal state. This is a hand-coded projection,
not a TLA+ execution or proof of arbitrary JS refinement, receipt authenticity,
host isolation, concurrency, withdrawal behavior or progress.

From repository root with Node 24.22.1:

    node --test formal/pinned-reveal.test.mjs
    IRON_BIRD_REVEAL_MUTANT=1 node --test formal/pinned-reveal.test.mjs

Observed: normal exit 0 (672 reveals, 588 refusals); mutant exit 1,
“Missing expected exception: aARABbB”. Only the in-memory reveal guard
changes to allow one seal. After a is refused and A succeeds, R opens
before B. A loader or syntax failure would not demonstrate sensitivity.

## Withdrawal and retries (#610)

Separate bounded oracle extension, not part of Reveal.tla. For each withdrawing
seat enumerate the 630 permutations of AABBWRR (two valid deliveries per
seat, one withdrawal and two reveal attempts), then append one final reveal
probe. While collecting, W aborts even if both seats sealed. After abort or
successful reveal every later scheduled operation must refuse with the phase
error. An early failed reveal leaves collection open. These checks compare
public operation results, not erasure of internal records.

Run the normal command above, then:

    IRON_BIRD_IGNORE_WITHDRAW=1 node --test formal/pinned-reveal.test.mjs

Per seat 162 schedules reveal before W and 468 abort. The no-op withdrawal
wrapper must fail with “Missing expected exception: AABBWRRR”: both seals
exist but the first reveal after withdrawal must refuse. Sequential synthetic
receipts only; no live reviewer, arbitrary concurrency or unbounded proof.
