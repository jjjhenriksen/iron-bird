# Distribution rights review

**Apache-2.0 adoption: BLOCKED.** This inventory is not a license, legal
clearance or permission to publish. A single missing permission or unresolved
notice blocks adoption, even if every test passes.

## Private source snapshot f293cc1

Scope: 124 tracked files before this review. Counts are by top-level path.
No tracked LICENSE or NOTICE file was found. The root and three plugin
package manifests are private and declare neither a license nor package
dependencies. Neither observation proves that the contents are original.

Paths (files) | Material | Evidence still needed
---|---|---
root (9), docs (14) | Project text, contribution guidance, settings and brand kit | Confirm contributor rights for text and code, including examples. Review artwork separately below.
packages (42), integration (12), scripts (4) | Domain libraries, adapters, tests and tooling | Check contributor permissions and copied snippets. Inventory any bundled runtime separately.
plugins (18) | Black Box, Proof and Review Board source, manifests and builds | Compare each build output against reviewed sources. Check any included SDK or other third-party files and retain applicable notices.
packs (8), demo (8) | Methods, exercises, synthetic cases and recordings | Verify rights to scenarios, quoted material and external examples. Synthetic data alone does not clear source text.
skills (3), templates (2) | Instructions, tests and role templates | Identify authors and any adapted prompts or examples; obtain reuse terms.
.github (4) | Three issue forms and a PR template | Resolve upstream versions and notice obligations below.

## Open provenance checks

- [Contribution guidance](../CONTRIBUTING.md) identifies adapted OpenClaw
  forms and references upstream PR style. The [upstream license](https://github.com/openclaw/openclaw/blob/main/LICENSE)
  inspected for this review was MIT, copyright 2026 OpenClaw Foundation
  (Git blob ed064819ab537575d0cad902f7e5af4a3488b1d0). Match the actual
  source revisions and compare copied text versus style alone. Preserve
  applicable copyright and permission notices for included material.
  Current upstream terms alone do not establish the original terms.
- Running [the artwork generator](brand-kit/build-assets.mjs) in a scratch
  directory with an empty assets folder reproduced all four SVGs byte for
  byte. That establishes reproducibility, not rights to the paths or mark.
  Confirm the source artwork and permitted brand use with the owner.
  The kit references system fonts; no font files were identified.

## Before reconsideration

Compare the proposed archive with this snapshot using git ls-tree -r
and a separate archive listing. Include generated files, this review and
later additions. For each included item retain its source revision, rights
holder, permission evidence, applicable terms and required notice location.
Exclude or replace uncleared material and repeat the comparison. For example,
a matching SVG with no artwork permission still blocks the candidate.
Only the owner can decide whether to adopt a license after review.
Publication and deployment require separate authorization.

## Repeatable private inventory

On Node 24 with Git, run `node scripts/rights.mjs > PRIVATE-NEW-PATH`
(use a fresh private output path). Exit 2 means the report was generated
but redistribution is blocked. Other errors mean no usable review.
Run `node --test scripts/rights.test.mjs` to compare with the Git tree.

The report pins HEAD and each path and blob, including this review. Source
categories are leads for the checks above, not claims about authorship.
The revision and path locate each source; use `git log --follow REV -- PATH`
to trace changes. Rights holders, grants, terms and notice locations remain
unverified for every entry. No category clears automatically. Untracked
files, generated archives and off-repo media need separate review against
the actual release candidate. No license or distribution authorization changes.
