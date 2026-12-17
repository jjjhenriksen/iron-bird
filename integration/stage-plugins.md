# Stage and check a private plugin set

Use a clean, reviewed checkout and Node 24 on POSIX. Work in a trusted
private parent with no concurrent writers. No install, credentials, SDK
or network required. Run from the repository root:

```sh
set -e
git rev-parse HEAD
parent=$(mktemp -d)
out="$parent/plugins"
pin=$(node integration/stage-plugins.mjs stage "$out")
printf 'Directory: %s\nInventory SHA-256: %s\n' "$out" "$pin"
node integration/stage-plugins.mjs verify "$out" "$pin"
```

Keep the commit and pin separately from the package set. Each existing
builder runs in its own Node process. The new 0700 directory contains
three standalone plugin directories and one inventory.json with sorted
relative paths and SHA-256 values for all 19 files. No runtime IDs,
timestamps or machine paths enter the inventory.

## Operator check before any authorized testing

Use the trusted verifier from that revision, the received directory and
the separately retained pin. Run the verify line again before loading
anything. Expect exit 0 and “Verified three plugin packages”. Never derive
the expected pin from the received copy. This checks bytes and layout,
not origin, code safety or host compatibility. On any error or interrupted
build, stop; do not overlay or repair the set. Investigate and stage a
fresh destination. Keep test logs outside it.

For local synthetic controls with the SDK fixtures (these tests rebuild
their own isolated copies, not the received set):

```sh
unset IRON_BIRD_SDK PROOF_SDK
node --test integration/stage-plugins.test.mjs plugins/*/*.test.mjs
```

In a separately authorized test harness, examine one child directory at
a time, never the parent as a plugin. Use its README and manifest, with
the SDK provided by the harness. Compare with these synthetic controls:

- black-box: replay the README decision, check its original payload;
  Node must support node:sqlite. No persistent archive is demonstrated.
- proof: for 10 ±0.05 mm, 10.04 ±0.03 must be inconclusive, not accepted.
- review-board: check the time, dates and units plan and refusal of a
  mismatched pin. A plan does not start reviewers or authorize challenges.

Record tool, expected and actual result, revision and pin privately.
Report untested host behavior as **not run**. Staging does not install,
configure or authorize anything.
