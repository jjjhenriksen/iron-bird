# Local archive destinations

For a disposable synthetic image only, create two empty regular files
/ib-private/approved and /ib-private/other (0666). In a separate copy
without the policy confirm both accept writes. Start a fresh OpenShell
sandbox with archive-sinks.yaml, no shared mounts or automatic providers.
Pass checkArchiveSinks a bounded spawnSync adapter running the supplied argv
via openshell sandbox exec with UTF-8, no TTY or login shell. Delete the
sandbox after the check, including on error.

The fixed JSON archive must arrive intact at the approved file. Require
an explicit permission refusal for the same bytes at the second file,
and verify both hashes at baseline and after each attempt. Retain only the
digest, counts and decision. This tests those local file writes, not network
egress, general export safety, archive redaction or authorization to publish.
