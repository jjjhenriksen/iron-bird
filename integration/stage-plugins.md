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
relative paths and SHA-256 values for all 30 files, including the Proof and
Review Board panels. No runtime IDs,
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

## Install and activate Review Board in a fresh profile

With OpenClaw 2026.12.10 on PATH, review the local source and its declared
capabilities before confirming both in one action. From the reviewed
checkout, using the separately retained inventory pin:

```sh
node integration/day-zero-review.mjs "$out" "$pin" "$parent/day-zero" --confirm-source-and-capabilities
```

This uses the native installer and validated configuration commands, accepts
only a new profile directory, and leaves existing OpenClaw state alone. If
install or validation fails, inspect the disposable directory; do not reuse
it as a fresh destination. Successful configuration is not Gateway readiness
or a live review. To start the isolated instance, use that profile's
`state` directory as `OPENCLAW_STATE_DIR` and its `state/openclaw.json` as
`OPENCLAW_CONFIG_PATH`; use loopback, token authentication and an unused port.
The preset only plans synthetic time and dates assignments.

## Stage and verify the full private suite

The full suite is a separate profile. Its inventory covers all fourteen
registry packages and is not interchangeable with the three-package profile.
Use a clean, reviewed checkout and a trusted private parent. Keep the
trusted verifier and pin separately from the bundle:

```sh
parent=$(mktemp -d)
node integration/stage-plugins.mjs stage-suite "$parent/suite"
```

Retain the printed pin with the source revision. On receipt, verify against
that separately retained pin with the same reviewed source revision:

```sh
node integration/stage-plugins.mjs verify-suite "$parent/suite" "$retained_pin"
```

Expect “Verified 14 plugin packages (full suite)”. Verification checks
registry agreement, the explicit file list, package identity and entries,
and exact bytes. It rejects extra or missing paths, even if the inventory
shipped alongside the packages is replaced. Never obtain the expected
pin from the received copy. Discard a failed disposable bundle and use a
new directory to retry; do not overlay it. The existing `stage` and
`verify` commands and day-zero Review Board workflow still use only the
legacy profile. Neither profile installs packages or authorizes host work.

The full suite requires Project’s `dist/inspection-entry.mjs` extension,
its existing `dist/index.mjs`, and the packaged inspection binder, inspection
and records modules. Binder byte changes require a fresh reviewed inventory pin,
not an allowlist change unless the shipped paths also change.
