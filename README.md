![Iron Bird. Make evidence load-bearing. A bench meter reads 182 ms, but the RETRY lead is unplugged.](docs/brand-kit/assets/readme-banner.svg)

# Iron Bird

**An overnight flight takes 405 minutes in one calculation and 225 in another.**
A reviewer wants to remove the `+1 day` label. Would that fix the discrepancy?

The flight leaves at 23:30 (UTC−07:00) and lands at 06:15 (UTC−04:00)
the next morning. The local date really does change. Subtracting the clock
readings ignores three hours of time difference. Keep the label, fix the
duration calculation, then rerun it: both calculations should show 225 minutes.

Iron Bird is an engineering review toolkit for OpenClaw. Follow a finding
back to its evidence, challenge the reviewer, and see which results need
a fresh run after a change.

**[Walk through the flight and bore reviews](docs/quickstart.md)**

Private prototype. These local examples use synthetic records. They do not
start live reviewers, prove reviewer isolation or authorize physical tests.

## Run locally

From the repository root, use Node.js 24 with npm and writable temporary
storage. No dependency install, credentials or Gateway required.

```sh
node demo/run.mjs
node demo/run.mjs --jsonl
node demo/bridge.mjs
npm run check
```

- **Flight and bore:** The first command reopens temporary SQLite logs and
  prints both reviews. In the bore example, 10.04 ± 0.03 mm spans
  10.01–10.07 mm. That crosses the 10.05 mm limit, so the measurement is
  inconclusive. Use `--jsonl` for two packets with observations and event exports.
- **Stick bridge:** The [separate bridge replay](docs/demo.md#cr-003--replay-the-synthetic-bridge-without-git)
  shows why a load test on specimen A cannot settle the question for B
  after a glue change. It is not a third JSON Lines packet.
- **Repository checks:** `npm run check` runs the tests and launches each
  package separately. See the [reproduction guide](docs/demo.md) for details.

## Scope and design

- [Product requirements](REQUIREMENTS.md) — agreed scope and boundaries.
- [Component design and CR-002](architecture-proposal.md) — proposed architecture and physical inspection scenario.
- [CR-001](CR-001.md) — overnight flight, a real defect and a mistaken objection.

A repository is one possible source of engineering changes, never a prerequisite.
