import hashlib, json, os, re, shutil, stat, subprocess, sys, tempfile
from pathlib import Path

def require(ok):
    if not ok:
        raise ValueError("Invalid seat operation")

def openssl(*args, cwd=None):
    return subprocess.run(["/usr/bin/openssl", *args], cwd=cwd, check=True,
        stdin=subprocess.DEVNULL, capture_output=True, timeout=2).stdout

def public_key():
    key = os.lstat("key")
    require(stat.S_ISREG(key.st_mode) and key.st_nlink == 1 and key.st_uid == os.geteuid())
    return openssl("pkey", "-in", "key", "-pubout", "-outform", "DER").hex()

def proof(message, pub=None, signature=None):
    with tempfile.TemporaryDirectory(dir=".") as tmp:
        Path(tmp, "message").write_text(json.dumps(message, separators=(",", ":")), "ascii")
        args = ["pkeyutl", "-rawin", "-in", "message"]
        if pub is None:
            return openssl(*args, "-sign", "-inkey", "../key", cwd=tmp).hex()
        Path(tmp, "pub").write_bytes(bytes.fromhex(pub))
        Path(tmp, "sig").write_bytes(bytes.fromhex(signature))
        openssl(*args, "-verify", "-pubin", "-keyform", "DER", "-inkey", "pub",
            "-sigfile", "sig", cwd=tmp)

def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()

def stamp():
    f = os.lstat("finding")
    require(stat.S_ISREG(f.st_mode) and f.st_nlink == 1)
    return [f.st_dev, f.st_ino, f.st_size, f.st_ctime_ns]

def run(token, op, data):
    os.umask(0o077)
    require(re.fullmatch("[0-9a-f]{64}", token))
    root = os.path.abspath("/tmp/iron-bird-" + token)
    if op == "init":
        os.mkdir(root, 0o700)
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    info = os.fstat(fd)
    require(info.st_uid == os.geteuid() and stat.S_IMODE(info.st_mode) == 0o700)
    os.fchdir(fd)
    if op == "dispose":
        require(public_key() == data and os.path.samestat(info, os.lstat(root)))
        shutil.rmtree(root)
        require(not os.path.lexists(root))
        return "disposed"
    if op == "init":
        try:
            openssl("genpkey", "-algorithm", "ED25519", "-out", "key")
            return public_key()
        except Exception:
            if os.path.samestat(info, os.lstat(root)):
                shutil.rmtree(root)
            raise
    if op == "stage":
        owner, peer, binding, text, marker = data
        require(owner != peer and owner == public_key())
        with open("finding", "x") as f:
            json.dump([text, marker], f)
        with open("policy", "x") as f:
            json.dump([owner, peer, binding, stamp()], f)
        return "staged"
    owner, peer, binding, fingerprint = json.loads(Path("policy").read_bytes())
    request, signature = data
    tag, actor, source, target, dest, nonce = request
    require(tag == "ib33/read" and re.fullmatch("[0-9a-f]{64}", nonce))
    require(stamp() == fingerprint)
    if op == "sign":
        require(actor == owner and source == binding and target in (owner, peer))
        Path("used-" + nonce).touch(exist_ok=False)
        return proof(request)
    require(op == "decide" and target == owner and dest == binding)
    require(actor in (owner, peer) and (actor == owner) == (source == binding))
    proof(request, owner if actor == owner else peer, signature)
    # For an own read, signing has already reserved the nonce here.
    Path(("seen-" if actor == owner else "used-") + nonce).touch(exist_ok=False)
    decision = ["ib33/decision", request, signature]
    if actor == peer:
        return ["denied", proof(decision + ["denied"])]
    text, marker = json.loads(Path("finding").read_bytes())
    return ["read", proof(decision + ["read", digest(text), digest(marker)]), marker]

print(json.dumps(run(*json.load(sys.stdin))))
