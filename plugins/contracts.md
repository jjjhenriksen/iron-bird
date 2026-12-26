# Local contract negotiation

After discovery, call loadCompatible(registry, id, supported, load) from
contracts.mjs. The host list and the package.json ironBird.contractVersions array declare
exact stable major.minor.patch strings with safe integer components. These
are protocol versions, not package releases. No ranges or implicit fallback.

Legacy manifest-only declarations remain readable. Declaring both locations
or using a package name that differs from the plugin ID blocks discovery.

Only after validation does load(entry, version) receive the registry entry
and highest numeric match. Its return value is passed through. Missing
declarations fail closed; existing discovery-only manifests stay discoverable.
No Gateway loader is installed or changed. Compatibility does not establish trust.

Run node --test plugins/contracts.test.mjs on Node 24. Synthetic manifests
and a counting loader test selection and refusal, not live plugin activation.
