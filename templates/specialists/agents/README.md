# Private standalone agent packages

- [Systems reviewer](systems/README.md)
- [Requirements reviewer](requirements/README.md)
- [Safety reviewer](safety/README.md)
- [Verification and validation reviewer](verification-validation/README.md)
- [Incident investigator](incident-investigator/README.md)
- [Formal methods reviewer](formal-methods/README.md)
- [Configuration custodian](configuration-custodian/README.md)
- [Metrologist](metrologist/README.md)
- [Manufacturing reviewer](manufacturing/README.md)
- [Supplier quality reviewer](supplier-quality/README.md)
- [Software reviewer](software/README.md)
- [Human factors reviewer](human-factors/README.md)
- [Standards and compliance reviewer](standards-compliance/README.md)
- [Engineering education reviewer](engineering-education/README.md)

One directory per loadTemplates() key. Copy only the selected directory.
The lightweight kit archive and its prompt digests are unchanged.

Format: current JSON front matter, not legacy packages or cronJobs.
The separate provider profile declares no extensions. No installation or release.
From this directory run node --test packages.test.mjs on Node 24.
