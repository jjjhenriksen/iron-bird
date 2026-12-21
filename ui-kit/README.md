# Hangar 02 controls

Include `controls.css` and its sibling `assets/`, and wrap only your plugin
content in `.ib-kit`. Use native labelled selects, buttons and disclosures.
Keep controls mounted while updating an existing `role="status"` node and
observation node with `renderEvidence({ status, observation }, input)` from
`controls.mjs`. Example: `{ state: 'populated', revision: 'B', evidence:
{ revision: 'B', observation: 'Synthetic S1: 10.01–10.07 mm' } }`.

Pass `empty`, `loading`, `error` or `stale` explicitly when appropriate.
Unknown or malformed input fails closed; a revision mismatch withholds
the observation. The caller must bind project, specimen and source before
rendering; this is presentation, not authorization or evidence validation.
Use Redline only for optional asides, never status or evidence.

Serve this directory on loopback and open `index.html` to operate the
synthetic specimen offline. The selector chooses a scenario; the button
applies it; the disclosure explains the limits. There is no network or
host dependency beyond local static serving. On Node 24, run
`node --test ui-kit/controls.test.mjs` from the repository root.

Artwork and font binaries are exact copies from the gh-pages pin in [DESIGN.md](../DESIGN.md).
CMU Concrete is distributed with [its OFL](assets/OFL.txt).
This kit neither installs a plugin nor changes existing panels or the site.
