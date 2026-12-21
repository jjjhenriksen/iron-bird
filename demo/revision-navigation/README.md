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

### Resume a paused correction

Open [Project home](http://127.0.0.1:8765/demo/revision-navigation/index.html)
in a fresh tab. Use Tab and Enter to open A1. Focus the limit selector,
type 3 to select 300 ms and activate **Fork A1 and save B2**. Bookmark
the B2 URL. Follow **Project home**, reload, and choose **Resume B2
correction**. Expect the same 300 ms draft in Authoring, not a submission.

Return home and activate **Simulate access loss**. Expect no continuation,
no draft text on Back, and unresolved B2 even with the bookmarked URL.
The synthetic viewer can still inspect public A1. This models tab-local
UI behavior only: sessionStorage retains the synthetic data and is editable.
No host authorization, secure erasure or cross-tab revocation is implied.

Chrome 159, keyboard, 320 × 680: [initial](resume-before.png),
[resume](resume-after.png), [restricted](resume-blocked.png).

### Challenge practice

Open either disclosed Checkride example. From Objection, Tab past Next
to try reusing E-182, then request a fresh measurement. The status explains
why the old reading is stale or shows a local draft. Next and Back retain
the choice. Reload clears it. This never submits a challenge, changes the
replay, or resolves dissent. Screen-reader speech requires separate testing.

### Keyboard focus regression · short viewport

In Chrome at 320 × 256 CSS pixels with forced colors and reduced motion,
open A1 Checkride. Use Tab and Enter to open the disclosed example. From
Objection, Tab to Next; press Enter and repeat through Replay. Repeat
with the missing-rerun example. After each Tab, check the full Next ring:
the focused button's bounding rectangle must start at least 7 px from
the top and end at least 7 px above the bottom (3 px outline, 4 px offset).
As a control, disable the timeline buttons' scroll margin and repeat:
the lower ring clips at Correction and Replay in Chrome 159.

With Chrome and a locally available `playwright-core`, run
`node demo/revision-navigation/timeline-browser.mjs` from the repository
root. If using an existing external installation, set `NODE_PATH` to its
`node_modules` directory. The script uses synthetic fixtures, blocks
external requests, and checks keyboard focus and status text in both
examples. Its negative control traps Tab on the stale choice in a fresh
page and requires the same focus assertion to fail. This does not qualify
spoken announcements; those still require a real screen-reader session.
