# usage: kilat-test.py BOX PROJECT_DIR   Orders one Kilat video, watches it, switches everything off after 7 minutes, then downloads it and counts the cost.
import json, sys, threading, time
from pathlib import Path
from ctl import ctl
box, project = sys.argv[1:3]; here = Path(__file__).parent; pause = threading.Event()
def status(b):
    try: return json.loads(ctl("status", b))
    except ValueError: return {}
cost = lambda sec, gb, cpu: sec * gb * 2.5e-6 + cpu * 2e-5 + sec * 20 * 7e-8
t0 = time.time(); print("order:", ctl("kilat", box, "24", project), f"sent in {time.time()-t0:.1f} s", flush=True)
while True:
    s = status(box)
    if "awakeMs" in s: break
    if time.time() - t0 > 420: print("7 minutes, switching off", ctl("kill", box)); s = status(box); break
    print(f"{time.time()-t0:4.0f} s", s.get("mode"), flush=True); pause.wait(12)
ready = time.time() - t0
runs = [json.loads(x["result"]) | {"awake": x["awakeMs"] / 1000} for x in s.get("partRuns", [])]; res = json.loads(s.get("result", "{}"))
parts = sum(cost(x["awake"], 24, x["cpu_s"]) for x in runs); joined = cost(s.get("joinAwakeMs", 0) / 1000, 12, res.get("cpu_s", 0))
row = {"job": f"kilat:{box}", "state": s.get("state"), "error": s.get("error"), "order_to_ready_s": round(s.get("awakeMs", 0) / 1000, 1), "parts_s": round(s.get("partsMs", 0) / 1000, 1), "join_box_s": round(s.get("joinAwakeMs", 0) / 1000, 1), "part_awake_s": [round(x["awake"]) for x in runs], "cost_parts": round(parts, 4), "cost_join": round(joined, 4), "cost": round(parts + joined, 4), **res}
with (here / "results.jsonl").open("a", newline="\n") as f: f.write(json.dumps(row) + "\n")
print(json.dumps(row)); 
if s.get("state") != "done": print((s.get("log") or "")[-600:])
print("on:", [b for b in [box, *(f"{box}-p{i}" for i in range(1, 5))] if status(b).get("live")])
if s.get("state") == "done": (here / "out").mkdir(exist_ok=True); t = time.time(); ctl("file", box, str(here / f"out/{box}.mp4")); ctl("file", box, str(here / f"out/{box}-phone.mp4"), "phone"); print(f"downloaded in {time.time()-t:.1f} s")
