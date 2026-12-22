<p align="center">
  <img src="https://jacquelinehenriksen.com/iron-bird/review-board.webp" width="84" alt="Quill, Review Board">
  <img src="https://jacquelinehenriksen.com/iron-bird/proof.webp" width="84" alt="Pip, Proof">
  <img src="https://jacquelinehenriksen.com/iron-bird/black-box.webp" width="84" alt="Reel, Black Box">
</p>

<h1 align="center">Iron Bird</h1>
<p align="center"><strong>A flight simulator for engineering judgment</strong></p>
<p align="center">
  <a href="https://jacquelinehenriksen.com/iron-bird/">Visit the workshop</a> ·
  <a href="https://youtu.be/QlLCRnAEqQE">Watch the demo</a> ·
  <a href="https://dev.to/jjjhenriksen/iron-bird-building-a-flight-simulator-for-engineering-judgment-3o5d">Read the DEV submission</a>
</p>

**We changed the design. Which conclusions can we still defend?**

In aviation, an *iron bird* is a ground rig where engineers connect aircraft
systems and test how they work together before they fly. Iron Bird brings
that idea to design review. It's an engineering environment built on
[OpenClaw](https://openclaw.ai/) where students and teams can practice
challenging a reviewer, tracing a claim to its evidence, and deciding what
needs another test.

## Your first review

A flight leaves at **23:30 UTC−07:00** and arrives at **06:15 UTC−04:00**
the next morning. The software reports **405 minutes** in the air.
A reviewer wants to remove the `+1 day` label.

**Would you change the label, the calculation, or both?**

Run the scripted exercise with **Node.js 24** and writable temporary
storage. No package install, API key, model, or Gateway required.

```sh
git clone https://github.com/jjjhenriksen/iron-bird.git
cd iron-bird
node demo/challenge.mjs
```

At the first prompt, type `challenge` to dispute the recommendation.
Follow the correction into revision 2, or type `stop` to leave it unresolved.

<details>
<summary>Compare your decision with the rerun</summary>

The reviewer caught the wrong thing. The local date really did change.
The clocks are three hours apart, so the flight took **225 minutes**.
Keep the label, correct the calculation, and look for `overturned` beside
the date challenge. [Inspect the original defect](CR-001.md).

</details>

## From a finding to a decision

Iron Bird's 14 plugins are designed to work together through conversation.
Start with a question, then inspect the record behind the answer.

| Ask | Where to look |
| --- | --- |
| What did we agree to test, and on which revision? | [Project](plugins/project/) · [Requirements](plugins/requirements/) |
| Which reviewer disagreed, and why? | [Review Board](plugins/review-board/) · [Risk](plugins/risk/) |
| Does this measurement actually meet the limit? | [Test Stand](plugins/test-stand/) · [Proof](plugins/proof/) · [Formal Workbench](plugins/formal-workbench/) |
| What needs another test after a change? | [Change Impact](plugins/change-impact/) · [Standards Watch](plugins/standards-watch/) · [Assurance](plugins/assurance/) |
| Can another team reconstruct the decision? | [Black Box](plugins/black-box/) · [Evidence Exchange](plugins/evidence-exchange/) |
| What escaped review, and what should we do differently? | [Field Investigation](plugins/field-investigation/) · [Continuous Improvement](plugins/continuous-improvement/) |

**Checkride** is the Review Board workflow we're building toward:
reviewers examine the same revision independently, commit their findings
before comparing notes, and answer challenges to specific claims.
The student directs the fix. A different reviewer checks it. The history
should keep the dissent as carefully as it keeps the final decision.

## Inside the OpenClaw demo

**[Watch the two experiments](https://youtu.be/QlLCRnAEqQE)** ·
[Run notes and test build](https://github.com/jjjhenriksen/iron-bird/issues/45#issuecomment-7937561439)

- **00:00 · Both reviewers finished. Where were the reviews?** OpenClaw
  dispatched metrology and statistics assignments against the same NIST
  calibration data. Review Board collected **0/2** replies on the first
  launch and **2/2** on a test build with a longer deadline and shorter
  report instructions. After a Gateway restart, Black Box recovered both
  launch records in order from SQLite. The video shows a read-only viewer
  querying that archive, not the original dispatch.
- **[01:06 · Can you check a part without the answer key?](https://youtu.be/QlLCRnAEqQE?t=66)**
  In a separate test, NVIDIA OpenShell blocked access to a protected
  reference while the handler checked the assigned synthetic specimen.
  Gateway registration was simulated for this test.

**Prototype status:** The archive test recovered launch history, not sealed
findings. A continuous live Checkride with demonstrated reviewer isolation,
challenge, correction, and independent reverification remains open.
These exercises do not authorize physical tests or certify a design.

## Take it to the bench

A bore measures **10.04 ± 0.03 mm** against a **10.05 mm** maximum.
The central reading is under the limit, but the interval crosses it.
The useful result is *inconclusive*. Get a more precise measurement.

Now try a different problem: [can one reading cover two specimens?](docs/demo.md#judge-operated-specimen-check)
Choose **Check S1 → Apply to S2 → Replay**.

![Synthetic browser replay: the reading belongs to S1. Transfer to S2 is refused.](demo/revision-navigation/judge-replay.png)

### Explore locally

| From the repository root | What to look for |
| --- | --- |
| `node demo/run.mjs` | Read-only flight and bore replays, independent of your interactive choices. |
| `node demo/run.mjs --jsonl` | Two packets with observations and events from reopened SQLite logs. |
| `node demo/bridge.mjs` | Why changing the glue makes the old load result stale. |
| `npm run check` | Automated tests and standalone package smoke checks. |

[Quickstart](docs/quickstart.md) · [Plugin registry](plugins/registry.md) ·
[Requirements](REQUIREMENTS.md) · [Architecture](architecture-proposal.md) ·
[Contributing](CONTRIBUTING.md)
