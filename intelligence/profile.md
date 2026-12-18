# Reopen a synthetic specialist rating

Run `node --test intelligence/profile.test.mjs intelligence/calibration.test.mjs`.
Use `saveProfile(path, { specialist, modelPin, evaluation }, rows)` with a new
file, exact revision identifiers and one run of synthetic [cases](calibration.md).
Keep the returned SHA-256 digest separately. Never use a moving model alias.

`restoreRating(path, digest, identity, discipline)` checks the file and matches
all three identifiers before reconstructing accuracy from case counts across
confidence buckets. Missing domains, abstentions alone and different pins
return null, not zero. Changed bytes throw. Keep the evidence alongside n;
a small sample cannot establish competence. The caller supplies trustworthy
pins, digest and adjudication; this does not authenticate them or run a model.
