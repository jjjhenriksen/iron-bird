# Iron Bird agent contract

Read CONTRIBUTING.md before changing this repository. These rules apply to
every workstream, including automation and documentation. They constrain
existing authority; they do not grant permission to merge, deploy or publish.

## Before editing
- Confirm the private remote, branch, current main, write scope and clean
  worktree. Do not overwrite another lane. Check for an existing owner and PR.
- Pick one open demo leaf. Record the expected observation and the check
  that would falsify it. File missing issues before work. If there are two
  independently useful outcomes, split the issue and use separate branches.
- Use synthetic inputs. Never put live student records, credentials, private
  transcripts or unredacted runtime identifiers in evidence.

## Design rules for visible changes
- Read [DESIGN.md](DESIGN.md) and the [brand kit](docs/brand-kit/README.md)
  before editing plugin interfaces, conversation output, exports, or README art.
  Reuse their SVG marks and color tokens rather than inventing variants.
- Use the same reverse bird (dark body, silver outline) on oxblood and
  gunmetal. Brass is a rule or highlight, not a verdict. No beige, wing
  stripe, decorative gauges, or certification seals.
- Design for conversation first. Make the observation and its limits
  understandable in plain text. Let richer views show evidence gaps and
  invite inspection rather than requiring more reading.
- Keep scope, revision, evidence provenance, dissent, and the next authorized
  action visible. Label synthetic and replayed evidence; never imply that
  `Not run` passed. Give finding and dissent equal weight after reveal, and
  expose counts only before reveal. Drafting is not submission.
- Use explicit labels alongside state colors, visible keyboard focus, and
  layouts that reflow on narrow screens. For visual PRs, include before/after
  evidence and report which rendering and interaction checks actually ran.

## During review
- One independently testable and revertible outcome per PR. Keep its tests
  and necessary docs together. Stop on unrelated defects; file them separately.
- Use the repository templates. Never reduce tests, change acceptance criteria,
  grant permissions or edit the gate to make your own result green.
- Run focused checks, npm run check and npm run check:pr -- NUMBER. Review
  every hunk against the issue on the current base. Missing access, stale
  results, conflicts or unknown checks block merge. Report why; never bypass.
- Do not confuse the product with its development process. Checkride reviewers
  recommend only; students direct fixes and personally merge their work.
  Only explicitly authorized Iron Bird development PRs may be agent-merged.

## After merge
Fetch main, verify the exact merged change in a clean checkout, then post the
per-criterion receipt in CONTRIBUTING.md. Never bulk-close from a test count.
Keep missing live evidence open even if fixtures pass. Reopen unsupported
closures with the missing observation and next check. Notify Integration of
verified results. Close parents only after a separate dependency audit.
