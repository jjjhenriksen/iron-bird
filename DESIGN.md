# Iron Bird design

**Make evidence load-bearing.** Iron Bird should feel like a curious workshop:
rigorous about the evidence, relaxed about itself. Teach by letting the reader
see or try the thing, not by making every surface read like a report.

[Brand kit and assets](docs/brand-kit/README.md) ·
[UI specimens](docs/brand-kit/index.html) ·
[Proposed README treatment](docs/brand-kit/README-treatment.md)

## Identity

The bird is a grounded test article: swept wing, folded beak, inspection port,
planted feet. On dark grounds use the same dark body and silver outline on
oxblood and gunmetal. Use the simplified mark at 16–24 px and the single-ink
mark on light print. Use one bird per surface, not one per card. No wing stripe,
beige, airline insignia, or certification seal.

| Color | Value | Role |
| --- | --- | --- |
| Oxblood | `#6B1D2F` | Brand fields; not small text on dark surfaces |
| Brass | `#D9B46D` | Rules, links and highlights; never a verdict |
| Gunmetal | `#333B46` | Raised working surface |
| Hull | `#1E252E` | Working background and dark bird body |
| Silver | `#C8D2DA` | Reverse outline and secondary text |
| Chalk | `#F3F5F7` | Primary text on dark grounds |

Keep typography direct: system sans for reading, monospace for record IDs,
timestamps and aligned quantities. Use the spacing tokens and flat surfaces
with rules; skip decorative grids, glow, dense badge stacks and KPI filler.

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
