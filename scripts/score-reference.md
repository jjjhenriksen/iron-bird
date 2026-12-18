# Frozen binary reviewer scoring

Node 24: node --test scripts/score-reference.test.mjs. Synthetic control only.

Before collecting replies, independently verify dataset rights, manifest and
holdout history. Keep the plan private off-repo: UTF-8 JSON with modelRevision,
rubric "binary-v1" and cases [{id, prompt, expected}]. Freeze its SHA-256
before dispatch. Send only prompts, not labels. Require exactly pass, fail
or abstain, with no surrounding whitespace. Expected labels are pass or fail.

Call scoreReference(planBuffer, frozenHexDigest, replies) with trusted host
receipts {id, modelRevision, planHash, text, finishReason}. Require stop for
credit. Omit absent replies, never silently retry or drop invalid responses.
Report correct/planned and correct/answered separately (undefined if zero).
Record the host build, settings, command and exposure audit separately.
The scorer cannot authenticate receipts, verify independence or run a model.
