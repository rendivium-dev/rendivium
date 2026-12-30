# Stopwatch: renders short samples spread over the video and works out how heavy one frame is.
# Chrome needs a moment to warm up, so only the pace after every worker has drawn its first frame counts.
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HOME=/root
cat > /quote.mjs <<'NODE'
import { spawn, execSync } from "node:child_process";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { cpus } from "node:os";

const dir = process.argv[2], cores = cpus().length, FRAMES = 45, SAMPLE_LIMIT = 45, TOTAL_LIMIT = 75;
const now = () => performance.now() / 1000;
const busy = () => readFileSync("/proc/stat", "utf8").split("\n")[0].trim().split(/\s+/).slice(1).map(Number).reduce((a, v, i) => ([3, 4].includes(i) ? a : a + v), 0) / 100;
const save = (o) => { writeFileSync("/result.tmp", JSON.stringify(o)); renameSync("/result.tmp", "/result.json"); };

function sample(start, end) {
  return new Promise((resolve, reject) => {
    const t0 = now(), marks = [];
    const p = spawn("hyperframes", ["render", dir, "--start", start, "--end", end, "--quality", "delivery", "--workers", cores, "-o", "/work/s.mp4"].map(String), { detached: true });
    const stop = setTimeout(() => { late = true; process.kill(-p.pid, "SIGKILL"); }, SAMPLE_LIMIT * 1000);
    let late = false, tail = "";
    const read = (b) => { tail = (tail + b).slice(-4000); for (const m of String(b).matchAll(/"code":"capture","done":(\d+)/g)) marks.push([+m[1], now() - t0]); };
    p.stdout.on("data", read); p.stderr.on("data", read);
    p.on("close", (code) => {
      clearTimeout(stop);
      if (code !== 0 && !late) return reject(new Error(tail.slice(-500)));
      const warm = marks.find(([n]) => n >= cores), last = marks.at(-1);
      const pace = warm && last && last[0] > warm[0] ? (last[1] - warm[1]) / (last[0] - warm[0]) : last ? last[1] / Math.max(1, last[0]) : SAMPLE_LIMIT;
      resolve({ start, frames: last?.[0] ?? 0, wall: now() - t0, pace, late });
    });
  });
}

try {
  const tag = readFileSync(`${dir}/index.html`, "utf8").match(/<[^>]*data-composition-id[^>]*>/)[0];
  const duration = +tag.match(/data-duration="([\d.]+)"/)[1], fps = +(tag.match(/data-fps="(\d+)"/)?.[1] ?? 30);
  const t0 = now(), c0 = busy(), done = [];
  for (const f of [0.34, 0.6, 0.08, 0.86]) {
    if (now() - t0 > TOTAL_LIMIT - SAMPLE_LIMIT / 2) break;
    const start = Math.floor(duration * f * 2) / 2;
    done.push(await sample(start, start + FRAMES / fps));
    if (done.at(-1).late) break;
  }
  const frame = done.reduce((a, s) => a + s.pace, 0) / done.length;
  const whole = done.filter((s) => !s.late), extra = whole.length ? whole.reduce((a, s) => a + s.wall - s.pace * s.frames, 0) / whole.length : 15;
  const r = (n, d = 2) => +n.toFixed(d);
  save({ duration, frame_s: r(frame, 4), overhead_s: r(extra), estimate_s: r(extra + frame * duration * fps, 1), per_video_s: r((frame * fps), 2), samples: done.map((s) => [s.start, s.frames, r(s.wall), r(s.pace, 4)]), late: done.some((s) => s.late), quote_s: r(now() - t0, 1), cpu_s: r(busy() - c0, 1), cores });
} catch (e) {
  save({ failed: String(e.message ?? e).slice(0, 600) });
}
try { execSync("pkill -9 -f chrome || true"); } catch {}
NODE
node /quote.mjs "$1"
