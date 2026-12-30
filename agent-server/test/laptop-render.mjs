// Stands in for render-server on this computer: same addresses, same answers, and it really renders with HyperFrames.
// For tests only. node test/laptop-render.mjs  (port 8791)
import { spawn, execFileSync } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

const HF = join(homedir(), "AppData/Local/npm-cache/_npx/51836c3dfec0c04d/node_modules/hyperframes/dist/cli.js"), WORK = join(import.meta.dirname, "work"), TOKEN = "laptop-test-only";
const jobs = new Map();
http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), [, , name = "", action] = u.pathname.split("/"), say = (code, b) => r.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(b));
  if (q.headers.authorization !== `Bearer ${TOKEN}`) return say(403, "forbidden");
  if (!/^[a-z0-9-]{3,40}$/.test(name)) return say(400, "bad name");
  const job = jobs.get(name), dir = join(WORK, name);
  if (q.method === "GET" && action === "file") { if (!existsSync(`${dir}/out.mp4`)) return r.writeHead(200, { "content-type": "video/mp4" }).end(); return pipeline(createReadStream(`${dir}/out.mp4`), r.writeHead(200, { "content-type": "video/mp4" })).catch(() => {}); }
  if (q.method === "GET") return say(200, job ? { state: job.state, log: job.log.slice(-1500), result: job.result, live: job.state === "running" } : { live: false });
  if (action === "kill") { if (job?.state === "running") { job.state = "killed"; try { execFileSync("taskkill", ["/PID", String(job.p.pid), "/T", "/F"], { stdio: "ignore" }); } catch {} } return say(200, { ok: true }); }
  if (action !== "render") return say(404, "not found");
  if (job?.state === "running") return say(200, { error: "already running" });
  rmSync(dir, { recursive: true, force: true }); mkdirSync(`${dir}/p`, { recursive: true });
  await pipeline(q, createWriteStream(`${dir}/p.tgz`));
  try { execFileSync("C:/Windows/System32/tar.exe", ["-xzf", "../p.tgz"], { cwd: `${dir}/p` }); } catch (e) { return say(200, { error: `unpack: ${e.message.slice(0, 200)}` }); }
  const j = { state: "running", log: "", t: Date.now() }; jobs.set(name, j);
  j.p = spawn(process.execPath, [HF, "render", `${dir}/p`, "--quality", "delivery", "--workers", "3", "-o", `${dir}/out.mp4`], { env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" } });
  for (const s of [j.p.stdout, j.p.stderr]) s.on("data", (b) => (j.log = (j.log + b).slice(-20000)));
  j.p.on("close", (code) => { if (j.state !== "running") return; const good = code === 0 && existsSync(`${dir}/out.mp4`); j.state = good ? "done" : "failed"; j.result = JSON.stringify(good ? { render_s: (Date.now() - j.t) / 1000, file_mb: statSync(`${dir}/out.mp4`).size / 1e6 } : { failed: "render line 10" }); console.log(name.slice(0, 8), size(u), j.state, j.result); });
  say(200, { ok: true, readyMs: 0 });
}).listen(8791, "127.0.0.1", () => console.log("laptop render server on 8791"));
const size = (u) => `${u.searchParams.get("size")} GB`;
