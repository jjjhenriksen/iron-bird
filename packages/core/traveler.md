# Synthetic fabrication traveler

Run `node --test packages/core/traveler.test.mjs` on Node 24.
Use traveler(designs, pin) with a released openDesigns snapshot. The
ordered operations array supplies the sequence. One drawing, material
and tolerance component each apply to every step.

Before reuse call checkTraveler(designs, saved, current) with the
authoritative current release pin. A different baseline makes the whole
traveler stale even if component revisions did not change. The changes
array covers component differences only. Regenerate rather than editing
the old traveler. Invalid or unavailable inputs block use.

Release status and revision identities are supplied, not authenticated.
No automatic discovery of supersession, shop authorization, material
inspection or physical conformance is implied.
