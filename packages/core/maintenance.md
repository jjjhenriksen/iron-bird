# Synthetic maintenance schedule

Run `node --test packages/core/maintenance.test.mjs` with Node 24.
Call maintenanceStatus(designs, service, asOf, reading) using the
applicable openDesigns pin. Its configuration includes components and
maintenance with positive integer days and cycleLimit. Service and
reading each carry design (projectId, id, revision), integer serial,
UTC date (YYYY-MM-DD) and cumulative cycles.

Evaluate at each reading and on the returned dueDate. Either inclusive
limit makes maintenance due. Missing, rolled-back, mismatched or outdated
usage leaves status unknown unless the calendar already requires service.
Invalid schedules throw. Both triggers may be present; the snapshot cannot
infer when a count crossed its threshold between readings.

The caller supplies the last service, applicable revision and trustworthy
same-day reading. No live telemetry, notifications or fitness decision.
