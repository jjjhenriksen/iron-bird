"""Fixed canonical main process for a gateway-finalized ephemeral reviewer."""
import hashlib, json, secrets, signal, subprocess, sys
signal.alarm(240)
program, case, ticket, pin = sys.argv[1:]
def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()
if digest(program) != "b4395f17af011cd444ee48bf1b4da9bca099c12ce914e651792743b964c094db" or digest(case) != pin:
    sys.exit(2)
boot = secrets.token_hex(32)
def send(**fields):
    print(json.dumps(dict(boot=boot, **fields), separators=(",", ":")), flush=True)
send(ready=True, pin=pin, ticket=digest(ticket))
token = None
disposed = False
for index in range(1,11):
    line = sys.stdin.buffer.readline(49152)
    if not line.endswith(b"\n"):
        break
    packet = json.loads(line)
    if packet["boot"] != boot or packet["index"] != index:
        break
    nonce = packet["nonce"]
    if disposed:
        if packet.get("finish") is True:
            send(index=index, nonce=nonce, finished=True)
            sys.exit(0)
        break
    body = packet["stdin"]
    key, op, data = json.loads(body)
    if index == 1:
        token = key
        if op != "init":
            break
    elif op != "dispose" and (index >= 9 or op not in (("stage",) if index == 2 else ("sign","decide"))):
        break
    if key != token:
        break
    p = subprocess.run(["/usr/bin/python3","-I","-c",program], input=body.encode(),
                       capture_output=True, timeout=3)
    if p.returncode or p.stderr:
        break
    disposed = op == "dispose"
    if disposed and json.loads(p.stdout) != "disposed":
        break
    send(index=index, nonce=nonce, code=0, stdout=p.stdout.decode(), stderr="")
sys.exit(20)
