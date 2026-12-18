# Synthetic revision navigation

From the repository root, serve the files on local loopback (for example
`python3 -m http.server --bind 127.0.0.1 8765`). Open
[Authoring on A1](http://127.0.0.1:8765/demo/revision-navigation/index.html?project=retry-bench&revision=A1&view=authoring).
A2 is explicitly selectable. Tab to Checkride and press Enter; repeat for
Black Box. Each view displays A1 and its own A1 record. Reload Black Box:
the URL still identifies the exact project and revision.

Repeat with `project=retry-bench-partial` (A2 exists there, but A1 does not).
All three views show **Revision unresolved**, not A2 data. Only deliberately
selecting A2 changes the requested revision.

The reusable resolver takes URL state and available records separately.
Unknown, duplicate, or absent pins do not select another record. Links
preserve the requested pin, even when it cannot be resolved. The demo reads
synthetic records only; it does not run a Checkride, expose sealed content,
write an archive, or register Control UI surfaces.

## Review evidence

- [Before](before.png): base dependency demo, fixed revision header and no
  suite navigation. There was no equivalent three-view journey to capture.
- [After](after.png): Black Box on A1 reached by Tab and Enter through
  Checkride with A2 available.
- [Negative control](missing.png): the same keyboard journey with A1 missing,
  still visibly pinned to unresolved A1 with A2 available.

Captured in headless Chrome 159 at 640 × 620 on macOS. Verified view, scope,
record text, keyboard focus and reload; not a screen-reader or live host check.

### Fork a synthetic draft

In a fresh browser session on A1 Authoring choose 240 or 300 ms and activate
**Fork A1 and save B2**. This stores a fixed A1 → B1 copy → B2 edit history
in session storage. Open Checkride, reload and return to A1. B2 has no
review results; A1 keeps its original status. A new isolated session has
no B2. Storage is not authenticated or shared project persistence.

[Before](fork-before.png) · [Keyboard control](fork-control.png) ·
[B2 review after reload](fork-review.png). Chrome 159, synthetic records.

### Inspect a stale reading

On A1, Tab to Proof, press Enter, then Tab to Inspect reading and press
Enter. Escape returns focus to Inspect reading. Repeat in Black Box.
Both show E-182, A1, missing uncertainty and the changed runner. This
synthetic observation cannot support a new decision. A2, missing A1 and
Checkride have no inspector for it.

[Before](inspect-before.png) · [Proof](inspect-proof.png) ·
[Black Box](inspect-replay.png). Keyboard and matching text checked in
Chrome 159 at 360 × 680. No live integration or screen reader tested.

### Follow a disputed measurement

On retry-bench A1, choose Checkride. Only the seal count appears for the
collecting review. Tab to **Open disclosed example**, press Enter, then
Tab and Enter at each step: Objection → Correction → Rerun → Replay.
Focus moves to each heading. Reload and choose **Open example without rerun**:
both final steps say **Not run**, never a pass.

[Before](timeline-before.png) · [Replay](timeline-after.png) ·
[Missing rerun](timeline-missing.png). Chrome 159, 320 × 680.
These separate synthetic examples load on demand. No real findings, host
access control, live review, archive writes or screen-reader qualification.
