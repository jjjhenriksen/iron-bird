# Boundary inventory, not proof completion

At repository root run Node 24.22.1: node formal/ledger.mjs
and node --test formal/ledger.test.mjs. The first command needs Git.
Each indexed or nonignored untracked path must occur exactly once in
the union of formal/obligations/*.json. A new module, even alongside mapped siblings, fails the CLI
until explicitly mapped. Review each addition; do not regenerate by glob.
The negative test adds packages/core/new.mjs. All results remain open.

Baseline e392b07 plus these inventory files. This checks path membership,
not changed content, ignored files, nested repository contents, semantic
adequacy, proof completion or host enforcement. Each path has a primary
obligation, not necessarily its only one. Check deployment, authentication,
storage, external tools and physical measurements independently. Track
statements, assumptions, checker versions and controls separately under #257.

Refresh against 1e2092f: 255 additional paths, 573 total. The normal test
suite checks tracked paths using Git. Stage new files and their reviewed
mappings together before running it. The CLI additionally checks nonignored
untracked files. Neither check certifies any property.

## Adding or moving files

Stage the file and its explicit mapping in the same change. Use the
top-level directory name for the JSON filename, except packages/core
(foundation), other packages (package name), packs (learning) and root
files or .github (project). For example, register packages/proof/new.mjs
in formal/obligations/proof.json under its reviewed primary property.
For cross-cutting work use a separate workstream file if needed.
Each new lowercase alphanumeric or hyphenated JSON file lists itself
under “Reject unmapped paths without inferring proof status”. No index
edit is needed. Repeated property names across files combine; repeated
paths fail, even under the same property. When refreshing an older branch,
move only its mapping delta to the relevant files; do not restore paths.json.
