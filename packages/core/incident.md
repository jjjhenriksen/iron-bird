# Configuration at incident time

Run `node --test packages/core/incident.test.mjs` on Node 24.
Pass incidentConfiguration an openDesigns history, installation rows for
one assembly, a slot and a nonnegative integer tick. Include serial
(nonnegative integer) and design (exact project, ID and revision pin)
on each row. Split at any change. Installation is inclusive, removal
exclusive; null removal is open-ended.

A gap or any overlapping slot history returns unresolved. Invalid
intervals, invalid selected serials and unavailable design pins block
lookup. Never substitute the latest design. The synthetic result reports
recorded component revisions, not physical presence or cause of failure.
