# Pre-seal OpenShell file check

Trusted coordinator only. Build one disposable image with distinct synthetic
regular files /ib-private/a and /ib-private/b outside the working directory.
Independently hash both inside the same image without the seat policies.
Create two fresh sandboxes on that image with seatPolicy('a') and seatPolicy('b')
respectively, no shared writable mounts or providers. Before sealing call
checkSeatFiles(aDigest,bDigest,run). Map each actor to its own sandbox;
run the supplied argv via bounded openshell sandbox exec with no TTY or
login shell and return UTF-8 spawnSync output. Abort on any error and
clean up both seats. Only counts are returned. This checks these two files,
not session identity, other channels, or the seal itself.
