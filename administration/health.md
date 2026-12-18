# Synthetic dependency health

Run `node --test administration/health.test.mjs` on Node 24. Supply
adminHealth with trusted synthetic storage, provider and sandbox probes.
Missing or null probes are unconfigured. Only literal true is healthy.
Errors, malformed responses and timeouts are unavailable. All three must
pass. No raw responses, exception text or caller-defined keys are returned.

The default one-second timeout bounds waiting for asynchronous results,
not blocking code. It does not cancel underlying work. These checks do
not establish live connectivity or control what adapters log themselves.
