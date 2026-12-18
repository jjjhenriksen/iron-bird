# Local plugin discovery

Run node plugins/registry.mjs on Node 24 to list the declared IDs. The
registry.json array names direct child directories, not entrypoints. Use
lowercase letters, digits and single internal hyphens for directories and
IDs. Only listed directories participate. Use a trusted stable local tree.

discoverPlugins() rebuilds a Map from ID to directory and manifest each
time. Edit the list to register or remove a manifest. A collision, bad ID,
missing file or symlink at a listed directory or manifest aborts discovery.
No partial map is returned. This reads JSON only; it does not install, load,
approve, negotiate compatibility or change Gateway configuration.

Run node --test plugins/registry.test.mjs for fresh-process replay and
duplicate controls. These check local discovery, not host activation.
