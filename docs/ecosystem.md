# Iron Bird ecosystem: what can I verify locally?

Snapshot: main at `b193685a605ffa6727256e07c5a00ebac02522f0`. Use Node 24
from that revision's root. This is a source inventory, not a deployment
report. Do not add a proposed change to the count until it lands and is
checked on the new main.

## Plugins — inspect the registry

Run `node plugins/registry.mjs`. Expect iron-bird-black-box, iron-bird-proof
and iron-bird-review-board. The [architecture](../architecture-proposal.md)
also assigns responsibilities to Project, Requirements, Risk, Test Stand
and Continuous Improvement. Those five have no separate manifests here.
A method in a package is not a plugin. [Discovery](../plugins/registry.md)
and [staging](../integration/stage-plugins.md) do not show host activation.

## Standalone skills — choose a method

[Skills](../skills/) has nine SKILL.md files: bridge-test-card and the
iron-bird- methods assurance, calibration, causes, challenge, fmea, interview,
trade and verification. Use the interview before drafting criteria and
verification to specify checks. A worked example is not an executed test
of a student's design or proof of installation.

## Agent templates — separate advice from action

Start with the [reviewer](../templates/reviewer.md) or
[implementation](../templates/implementation.md) brief. The nine
[specialist profiles](../templates/specialists/) cover engineering education,
human factors, manufacturing, requirements, safety, software, standards
compliance, systems and verification/validation. Distinct probes in files
do not establish distinct runtime identities or isolated sessions.

## Project templates — select the project context

The seven [project presets](../templates/projects/README.md) are aerospace,
civil, education, electrical, mechanical, robotics and software. For example,
pair civil and education for the bridge plan. The resulting observation
request is not a measurement. Do not count [discipline packs](../packs/)
as additional projects.

## Integrations — follow the evidence

The [integration directory](../integration/) has 33 top-level test files,
not 33 deployed connectors. Follow [paired collection](../integration/bridge.mjs)
through [manifest validation](../integration/paired-manifest.test.mjs).
A fresh reader must reject a replacement without matching external identity.
[Dispatch tests](../integration/runtime-dispatch.test.mjs) check a separate
boundary. Neither a signed payload nor a matching manifest demonstrates
a live Gateway round trip, reviewer isolation or tenant authorization.

## Reproduce the local checks

Run each line separately. A missing path, failed control or skipped check
leaves that claim unverified. To inspect a negative control, see the
[specialist catalog test](../templates/specialists/catalog.test.mjs):
a missing role or copied probe must fail validation.

```sh
node --test plugins/registry.test.mjs integration/stage-plugins.test.mjs
node --test skills/learning.test.mjs skills/*/*.test.mjs
node --test templates/specialists/catalog.test.mjs
node --test templates/projects/project.test.mjs
node --test integration/bridge.test.mjs integration/paired-manifest.test.mjs integration/runtime-dispatch.test.mjs
npm run check
```
