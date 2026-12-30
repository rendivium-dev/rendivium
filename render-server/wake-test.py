# usage: wake-test.py SIZE COUNT PREFIX  - starts COUNT boxes from the snapshot at once, prints when each was ready and when its 1 s video was done
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

from ctl import ctl, here

size, count, prefix = sys.argv[1], int(sys.argv[2]), sys.argv[3]
names = [f"{prefix}-{size}-{i}" for i in range(1, count + 1)]

with ThreadPoolExecutor(count) as pool:
    for name, out in zip(names, pool.map(lambda n: ctl("wake", n, size), names)):
        print(name, out[:200], flush=True)
for line in subprocess.run([sys.executable, str(here / "watch.py"), *names], stdout=subprocess.PIPE, encoding="utf-8").stdout.splitlines():
    name, body = line.split(" ", 1)
    s = json.loads(body)
    print(name, s["state"], "siap", s.get("readyMs"), "ms | video uji selesai", s.get("doneMs"), "ms |", s.get("result"), s.get("log", "")[-300:], flush=True)
