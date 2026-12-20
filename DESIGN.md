# Iron Bird design

**Make evidence load-bearing.** Iron Bird should feel like a curious workshop:
rigorous about the evidence, relaxed about itself. Teach by letting the reader
see or try the thing, not by making every surface read like a report.

[Brand kit and assets](docs/brand-kit/README.md) ·
[UI specimens](docs/brand-kit/index.html) ·
[Proposed README treatment](docs/brand-kit/README-treatment.md)

## Visual authority — locked

The [Iron Bird website](https://jacquelinehenriksen.com/iron-bird/) is canonical for all 14 plugins.
Use the approved [gh-pages snapshot](https://github.com/jjjhenriksen/iron-bird/tree/91843c665d96b84db28d1b6b8d4f713fa79c95e7)
as the reproducible baseline. Inspect it offline with
`git show 91843c6:style.css` and `git show 91843c6:index.html`.
Update this pin only after an approved site design change. Report conflicts
rather than inventing a local variant.

- Match the website roster to each plugin by slug. Reuse mark.svg and
  the corresponding WebP portrait. Do not substitute a certification seal.
- Use CMU Concrete (cmunorm.otf, cmunobx.otf) for reading and headings.
  Reserve Henriksen Redline Bold (HenriksenRedline-Bold.woff2) for asides,
  never measurements, errors or decisions. Keep IDs and quantities legible.
- Use cream #fff7df, ink #173640, deep teal #143640, oxblood #751e2c
  and gold #ffcf66. Follow the site button and focus rules. Preserve
  native host navigation. Gold is an action accent, never a verdict.
- Check each panel at 320 px and desktop width with real rendered fonts,
  decoded artwork, keyboard navigation, and long and empty records.
  The old kit demonstrates interactions only; it cannot override the site.

## Evidence and interaction

- **README and teaching:** Let the object carry the joke. A meter reads
  182 ms, but the retry lead is unplugged. Preserve the point in alt text.
- **Conversation:** Lead with the observation and its limit. “Normal took
  182 ms. That run didn’t test retries.” The rich view is optional.
- **Review Board:** Show what was decided, what it applies to, why, what's
  disputed, and who can act next. Give finding and dissent equal weight.
  Before reveal, expose counts only. Drafting is not submission.
- **Proof:** Keep the run and revision pinned. Distinguish not run,
  inconclusive, failed, and accepted. Never silently transfer results to
  another path, specimen, or revision.
- **Black Box:** Preserve originals and label amendments and replays.
  Show time with offset, provenance, and disposition separately.

Keep scope and material caveats visible without expansion. Use state labels
alongside color, visible keyboard focus, accessible names and reflow on narrow
screens. Show synthetic versus live provenance in plain language.
