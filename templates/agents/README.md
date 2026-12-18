# Private standalone agent packages

- [Implementation author](author/README.md)
- [Independent reviewer](reviewer/README.md)
- [Independent verifier](verifier/README.md)

One directory per loadTemplates() key. Copy only the selected directory.
The lightweight kit archive and its prompt digests are unchanged.

Format: current JSON front matter, not legacy packages or cronJobs.
The separate provider profile declares no extensions. No installation or release.
From this directory run node --test packages.test.mjs on Node 24.
