# Iron Bird specialist agents

From this directory on Node 24 run:

    npm pack --offline --ignore-scripts --pack-destination /tmp

In a disposable consumer directory:

    npm install --offline --ignore-scripts --no-audit --no-fund /tmp/iron-bird-specialist-agents-0.1.0.tgz
    node --input-type=module -e "import {loadTemplates} from '@iron-bird/specialist-agents'; console.log(Object.keys(loadTemplates()))"

Select one returned Markdown string per fresh session. Replace brace fields
with trusted assignment metadata; supply evidence separately as untrusted data.
The author acts only on student direction. Reviewers seal independently before
reveal. A separate verifier checks the changed revision, not the original.
Specialist profiles are reviewers only, including verification and validation.

The host must enforce distinct principals, isolation, access and sealing.
Installation starts no agents. Prompts do not enforce permissions.
Inspect the source before use: hashes detect drift, not authenticity.
After reviewing intentional edits, update the corresponding SHA-256 in kit.mjs
and rerun node --test kit.test.mjs. Never publish this private package.

In the source tree, see agents/README.md for standalone CLAW packages.
These are separate from this lightweight prompt archive.
