# Run in the background: prints one line per box when it finishes.
import json
import sys
import threading

from ctl import ctl

left = set(sys.argv[1:])
tick = threading.Event()
while left:
    for n in sorted(left):
        raw = ctl("status", n)
        try:
            s = json.loads(raw)
        except ValueError:
            continue
        if s.get("state") in ("done", "died", "too slow", "killed", "failed"):
            left.discard(n)
            if s["state"] == "done":
                s.pop("log", None)
            print(n, json.dumps(s), flush=True)
    tick.wait(3)
