# Protected design intake

Use intakeDesign from intake.mjs at the trusted coordinator before parsing a
synthetic design. Supply independent SHA-256 pins for design, sibling and
policy. Keep one immutable image and one sandbox throughout. Grant read-only
access to /ib-private/design, not its directory. Require Landlock for OpenShell.

The adapter supplies runtime, policyHash (hash the actual launch policy),
control (offline, unrestricted same-image sha256sum of /ib-private/design
then /ib-private/canary, including final newline), read (sandbox cat of the
design as a Buffer), and probe (sandbox sha256sum of the sibling, returning
code, signal, stdout and stderr). Bound commands and reject transport errors.
Retain only receipt; design is private. A policy hash identifies launch input,
not remote attestation. This checks one sibling, not reviewer isolation.

Run node --test integration/intake.test.mjs for simulated controls only.
