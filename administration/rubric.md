# Synthetic rubric service

Run `node --test administration/rubric.test.mjs` on Node 24.
The host creates one rubricService per exercise with its own trusted Map
from opaque session objects to role and ID. Keep the directory private.
Pass the host-resolved session separately from the request on every call.

Only instructors edit criteria. Learner attempts use the directory ID and
retain the original revision. Removing a session blocks its next call.
This in-process check does not authenticate network requests, issue real
sessions, alter accounts or persist classroom data.
