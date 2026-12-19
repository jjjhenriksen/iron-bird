![Iron Bird. Make evidence load-bearing. A synthetic bench meter reads 182 ms, but the RETRY lead is unplugged.](docs/brand-kit/assets/readme-banner.svg)

# Iron Bird

**Private prototype · Synthetic examples.** No live reviewers, proof of
reviewer isolation or authorization for physical tests.

**One flight, two durations: 405 minutes or 225?**

You leave at 23:30 (UTC−07:00) and land at 06:15 (UTC−04:00) the next
morning. A reviewer wants to remove the `+1 day` label. Would you change
the label, the calculation, or both?

Iron Bird is an engineering review toolkit for OpenClaw. Trace a finding
to its evidence, challenge the reviewer and see what needs a fresh test.

## Try the review

From the repository root, use Node.js 24 with writable temporary storage.
No install, credentials or Gateway required.

```sh
node demo/challenge.mjs
```

**Pause at the first prompt.** Decide what you would change before reading
on. Type `challenge` to dispute the proposed removal of `+1 day` and follow
the prompts, or type `stop` to exit without running revision 2.

### Replay both reviews

Ready for the answers? This separate, read-only replay prints the flight
and bore verdicts immediately. It does not use your interactive choices.

```sh
node demo/run.mjs
```

### What to look for

- **Flight:** Find `overturned` beside the date challenge. The local date
  changes, but the clocks are three hours apart. Keep the label. The
  corrected calculation gives `225/225 minutes` on the revision 2 rerun.
- **Bore:** Find `inconclusive`. The reading of 10.04 ± 0.03 mm spans
  10.01–10.07 mm, crossing the 10.05 mm limit. Request a more precise
  measurement rather than accepting or rejecting the part.

[Follow both reviews step by step](docs/quickstart.md).

## Can one reading cover two specimens?

This separate [browser demo](docs/demo.md#judge-operated-specimen-check) asks whether a measurement
of S1 can stand in for S2. Choose **Check S1**, **Apply to S2**, then
**Replay** to see why the second specimen needs its own reading.

![Synthetic browser replay, not live. S1 is 10 µm below the stated maximum. Transfer to S2 is refused. Uncertainty is unknown; no release decision.](demo/revision-navigation/judge-replay.png)

## More local checks

- `node demo/run.mjs --jsonl` — inspect two packets with the original
  observations and event exports from the reopened SQLite logs.
- `node demo/bridge.mjs` — see why changing the glue makes specimen A’s
  load result stale for B. The [stick bridge replay](docs/demo.md#cr-003--replay-the-synthetic-bridge-without-git)
  runs separately, not as a third packet.
- `npm run check` — run the tests and launch each package separately.

## Scope and design

- [Product requirements](REQUIREMENTS.md) — agreed scope and boundaries.
- [Component design and CR-002](architecture-proposal.md) — proposed architecture and physical inspection scenario.
- [CR-001](CR-001.md) — overnight flight, a real defect and a mistaken objection.

A repository is one possible source of engineering changes, never a prerequisite.
