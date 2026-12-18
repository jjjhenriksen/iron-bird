# Synthetic sandbox credential broker

Run `node --test administration/broker.test.mjs` on Node 24. The host binds
a dummy value and trusted in-memory materials lookup. Expose only request
through the guest interface. The sole permitted pair is fixture:materials
and check-availability. The adapter receives only the host dummy; a boolean
maps to a fixed availability status. Exceptions and other responses fail
without forwarding content. The host audit contains status codes only.

This tests broker outputs, not adapter logging, process isolation, real
credential storage or network egress. No real secrets or network calls.
