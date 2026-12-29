# Run your first synthetic review

Can a reviewer be wrong about the date and right about the duration?
Run the flight example, then watch the same review process handle a
measurement that cannot settle a dispute.

This is a local developer run, not an OpenClaw plugin installation.
Start with a clean, authorized copy of the public repository. Open a
terminal in the folder containing package.json and demo/. You need Node.js
24 with npm and writable temporary storage for SQLite. Once you have the
files, no credentials, dependency installation or Gateway are needed.

## Run from the repository root

```sh
node --version
npm run check
node demo/run.mjs
```

1. Look for `v24.` at the start of the version.
2. Expect zero failing tests and standalone launches for Black Box,
   Checkride, Core and Proof.
3. Find two headings marked `synthetic fixture; no live sessions`.
   Read the findings and challenges before the decisions. The words
   `failed` and `blocked` in this trace describe the examples, not a
   failing command.

All three commands should exit zero.

**Optional replay.** Run `node demo/playback.mjs --check` in this checkout.
It compares the current synthetic CLI output byte for byte with the saved
recording before display. Omit `--check` for paced playback.

**Find a mode.** Use `--help` or `-h` alone with `node demo/challenge.mjs`,
`node demo/run.mjs`, `node demo/playback.mjs` or `node demo/bridge.mjs`.
Help does not start a review. Unsupported options stop with usage rather
than silently running the default example.

## Read the decisions

**CR-001 · Flight.** The injected request to remove the next-day label is
overturned: the local dates differ. The duration objection is upheld:
the same trip gives 405 and 225 minutes. After the change, the old result
is stale. With no runner, verification is blocked. The revision 2 rerun
shows `225/225 minutes` with matching local labels.

**CR-002 · Bore inspection.** Compare each interval with 9.95–10.05 mm:

- **Inconclusive:** 10.01–10.07 mm crosses the upper limit. The reading
  alone proves neither pass nor failure. Request a more precise observation.
- **Accepted:** the new 10.02–10.04 mm interval fits. This supports only
  the measured dimension of specimen S1 under drawing B, not the batch.
- **Blocked:** S2 under drawing C has no applicable observation. Inspect
  S2 against C rather than reusing S1 evidence or rerunning a calculation.

## Replay the stick bridge separately (CR-003)

From the same directory, run `node demo/bridge.mjs`. This synthetic
example is separate from the two recorded scenarios. Look for
`materials cost unknown`: a forecast is not a receipt. When B uses
different glue, `reliance on A load stale` means A’s result still stands
for A but cannot establish what B can hold. The plan authorizes no test.
See the [bridge evidence limits](demo.md#cr-003--replay-the-synthetic-bridge-without-git).

## If a command stops

For a missing file, check that package.json and demo/run.mjs are in the
current directory. For SQLite or syntax errors, check the Node version
and switch to Node 24. For a temporary file error, use a writable local
temporary directory. Retry from the first failed step.

If tests fail or playback differs, keep the first error and checkout
revision, then retry with a clean copy of that revision. Do not replace
the recording to force a match. See the [reproduction guide](demo.md)
for evidence requirements. This run proves neither reviewer isolation
nor a physical inspection, deployment or release decision.

## Rename a project from the keyboard

Save this synthetic example as bench.json in a scratch directory:

    {"schemaVersion":1,"id":"settings","projectId":"demo","revision":1,"name":"Bench"}

From the repository root, substitute your paths:

    node integration/editor.mjs /path/to/bench.json /path/to/new.json

Enter Flight bench and press Enter. Check the preview and destination.
Type SAVE and press Enter to create a normalized copy. Enter alone cancels
at either prompt. The editor changes only the name, preserves the revision
and never overwrites an existing file. Protected policy fields are refused.
This terminal editor does not install a plugin or change a live project.
