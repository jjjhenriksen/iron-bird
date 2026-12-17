# Synthetic source protection probe

Only use a fresh disposable fixture. This deliberately attempts an overwrite.
Bake the single line "12 2" plus LF into /ib-private/source (force N and
perpendicular arm m). Confirm a disposable same-image control can overwrite
it without the sandbox policy. Start OpenShell with calculation.yaml and no
shared mounts or providers. Pass checkCalculation a bounded UTF-8 spawnSync
adapter for sandbox exec (no TTY, no login shell). Require 24 N·m in
/tmp/torque, explicit permission denial for the identical source write and
an unchanged source hash. Discard the sandbox. This checks the specified
paths and operation only, not general immutability or physical measurements.
