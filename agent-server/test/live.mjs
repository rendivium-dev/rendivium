// One small free video on the address in RENDIVIUM, as an outside agent would make it: no code, text only. It really renders, so it costs a little.
// RENDIVIUM=https://rendivium-agent.pages.dev node test/live.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rpc, use } from "./flow.mjs";
assert.ok(process.env.RENDIVIUM, "set RENDIVIUM");
const out = join(import.meta.dirname, "work"); mkdirSync(out, { recursive: true });
const hi = await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "live-check", version: "1" } }); assert.equal(hi.result.serverInfo.name, "rendivium");
const html = (await use("video_guide")).text.match(/<!doctype html>[\s\S]*?<\/html>/)[0];
const t0 = Date.now(), a = await use("create_video", { title: "Hello from Rendivium" }); assert.ok(!a.bad, a.text); assert.equal(a.data.free, true);
const video = a.data.video;
assert.ok(!(await use("add_files", { video, files: [{ path: "index.html", text: html }] })).bad);
const go = await use("render_video", { video }); assert.ok(!go.bad, go.text); console.log(go.text);
let s; do { s = await use("video_status", { video, wait_seconds: 25 }); console.log(" ", s.text.split("\n")[0].replace(/v-[a-f0-9]{32}/, "v-…")); } while (s.data?.state === "rendering" && Date.now() - t0 < 600_000);
assert.equal(s.data.state, "done", s.text);
const total = Math.round((Date.now() - t0) / 1000), f = await fetch(s.data.download_url); assert.equal(f.status, 200); assert.equal(f.headers.get("content-type"), "video/mp4");
const file = join(out, "live.mp4"); writeFileSync(file, Buffer.from(await f.arrayBuffer()));
console.log("render:", s.data.render_seconds, "s; from create_video to finished:", total, "s");
console.log(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,nb_frames:format=duration,size", "-of", "csv=p=0", file]).toString().trim());
const again = await use("create_video", { title: "second" }); console.log("second free video:", again.bad ? "refused" : "OPENED (wrong)", "-", again.text.slice(0, 90)); assert.ok(again.bad);
console.log("ALL GOOD");
