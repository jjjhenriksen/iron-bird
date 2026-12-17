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
