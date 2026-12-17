# Iron Bird
*Make evidence load-bearing.*

An agentic engineering environment for OpenClaw with assurance at its core.
Built to teach engineering judgment: when a reviewer is wrong, a learner should
be able to demonstrate why, challenge the finding and reconstruct the decision.

**Private prototype. Synthetic demonstrations, not live reviewer evidence.**

[First run: follow the synthetic review walkthrough](docs/quickstart.md).

Use Node 24. No install or credentials needed for these commands:

    npm run check
    node demo/run.mjs
    node demo/run.mjs --jsonl

The first command checks packages independently and together. The demo
reopens temporary SQLite logs and prints linked decisions. JSON Lines
retains both packets with original observations and event exports.
See the [private reproduction guide](docs/demo.md).

**CR-003 · Stick bridge.** Run `node demo/bridge.mjs` separately.
The [synthetic bridge replay](docs/demo.md#cr-003--replay-the-synthetic-bridge-without-git)
shows why a change of glue calls for fresh evidence. It is not a third
packet in the flight and bore demo.

- [Product requirements](REQUIREMENTS.md) — agreed scope and boundaries.
- [Component design and CR-002](architecture-proposal.md) — proposed architecture and physical inspection scenario.
- [CR-001](CR-001.md) — overnight flight, a real defect and a mistaken objection.

First milestone: demonstrate both scenarios with the same evidence model.
A repository is one possible source of engineering changes, never a prerequisite.
