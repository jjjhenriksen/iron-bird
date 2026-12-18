# Test profiles (Node 24)

- `node scripts/profile.mjs` defaults to local: packages, packs, formal,
  skills, templates and scripts.
- `node scripts/profile.mjs integration` runs integration, demo and plugin
  tests offline with fixture SDKs. Neither profile is live qualification.
- `node scripts/profile.mjs live` always blocks: the CLI has no authority.

An authorized host imports runProfile and calls
`await runProfile('live', host)`. Its trusted local host.authorize() must
check current scope, target, allocation and STOP before returning a function
bound to the approved operation. Return nothing to refuse. Do not connect
or acquire resources during authorization. Recheck revocation at use, throw
on failed checks, clean up and retain sanitized evidence in the host.
No grant is cached. The mode label is not a result.

Profiles select trusted code, not an OS network sandbox. The simulated
callback in profile.test.mjs tests dispatch order only. Keep live drivers
outside automatic test discovery. Continue running npm run check for the
full suite and isolated package launches.

## Required local regression pipeline

On Node 24 with npm on PATH, run `node scripts/regression.mjs` without
arguments. It runs local, integration, then the existing npm run check
(full discovery and standalone smoke). Overlap is intentional; never add
the test counts. It continues for diagnostics, but any failure, signal or
unavailable command leaves a nonzero exit. No live profile or hosted runner.
The authenticated PR metadata gate remains separate.

Run `node --test scripts/regression.test.mjs` for a disposable CLI control:
a simulated failing local profile followed by successful integration and
npm commands must exit 1. Removing npm from PATH must report blocked.
