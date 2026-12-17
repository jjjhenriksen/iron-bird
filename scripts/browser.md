# Disposable browser check

Use Node 24 and the absolute path to a trusted installed Chrome or Chromium.
From the repo root, set CHROME to that executable and TRACE to a new private file:

    node scripts/browser.mjs "$CHROME"
    node scripts/browser.mjs "$CHROME" mismatch > "$TRACE"
    node scripts/browser.mjs /nonexistent/iron-bird

Expect exit 0 (eight rows), 1 (deliberately expect nine; inspect the saved
JSON for launch, dom, compare), then 2 (blocked). Redirect to a fresh private
file outside the repository. Missing browser is not a pass. A crash, missing
output or 20-second timeout fails. The trace contains only status, synthetic
fixture digest and fixed stage names, never raw DOM, screenshots or paths.

Each invocation uses a new temporary profile and a self-contained data URL
with the seed 42 bore/2 readings. Cleanup runs on return, including failure.
This is a real browser executing synthetic inline JavaScript, not product
navigation, network isolation or a host security test. Node tests use a
simulated launcher for profile and output checks; run the CLI separately.
