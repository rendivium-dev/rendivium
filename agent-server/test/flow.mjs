// Plays two agents against the running server: one that only sends text, one with a terminal. Both really render.
// Needs test/laptop-render.mjs and wrangler dev running. node test/flow.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.RENDIVIUM ?? "http://127.0.0.1:8790", W = join(import.meta.dirname, "work", "agent"), CODE = "laptop-invite-only";
let n = 0;
export async function rpc(method, params) { const r = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }) }); return { http: r.status, ...(await r.json()) }; }
export async function use(name, args = {}) { const r = await rpc("tools/call", { name, arguments: args }); assert.ok(r.result, JSON.stringify(r)); return { text: r.result.content[0].text, data: r.result.structuredContent, bad: !!r.result.isError }; }
const probe = (f) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,nb_frames:format=duration", "-of", "json", f]));
async function finish(video, file) {
  const t = Date.now(); let s, asked = 0;
  do { s = await use("video_status", { video, wait_seconds: 25 }); asked++; } while (s.data?.state === "rendering" && Date.now() - t < 240_000);
  assert.equal(s.data.state, "done", s.text);
  const r = await fetch(s.data.download_url); assert.equal(r.status, 200);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return { took: s.data.render_seconds, asked, url: s.data.download_url, info: probe(file) };
}
if (process.argv[1] === import.meta.filename) {
  rmSync(W, { recursive: true, force: true }); mkdirSync(W, { recursive: true });
  const hi = await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(hi.result.serverInfo.name, "rendivium");
  console.log("tools:", (await rpc("tools/list")).result.tools.map((t) => t.name).join(", "));

  const textAgent = async () => {
    const guide = (await use("video_guide")).text, html = guide.match(/<!doctype html>[\s\S]*?<\/html>/)[0];
    const { video } = (await use("create_video", { title: "Hello from a text agent", invite_code: CODE })).data;
    const early = await use("render_video", { video }); assert.ok(early.bad); console.log("text agent, nothing sent yet:", early.text);
    await use("add_files", { video, files: [{ path: "index.html", text: html.replace("<h1>", '<img src="assets/a.png"><h1>') }] });
    const fix = await use("render_video", { video }); assert.ok(fix.bad); console.log("text agent, forgot a file:", fix.text.replace(/\n/g, " "));
    await use("add_files", { video, files: [{ path: "index.html", text: html }] });
    const go = await use("render_video", { video }); assert.ok(!go.bad, go.text);
    const twice = await use("render_video", { video }); assert.ok(twice.bad); console.log("text agent, asks twice:", twice.text);
    const r = await finish(video, join(W, "text.mp4")); console.log("text agent done:", r.took, "s,", r.asked, "status calls,", JSON.stringify(r.info));
    assert.equal(r.info.streams[0].width, 1920); assert.equal(Math.round(r.info.format.duration), 4);
  };
  const terminalAgent = async () => {
    const src = join(import.meta.dirname, "../../film-launch"), p = join(W, "film");
    for (const f of ["index.html", "sea.js", "sunrise.js", "hyperframes.json", "meta.json", "assets"]) cpSync(join(src, f), join(p, f), { recursive: true });
    const { video, upload_url } = (await use("create_video", { title: "Rendivium: a new video every day!", invite_code: CODE })).data;
    // the exact command the tool hands to an agent
    const up = execFileSync("C:/Program Files/Git/bin/bash.exe", ["-c", `tar -czf - . | curl -sS -X PUT --data-binary @- "${upload_url}"`], { cwd: p }).toString();
    const said = JSON.parse(up); assert.ok(said.ok, up); console.log("terminal agent sent", said.count, "files,", (said.bytes / 1e6).toFixed(1), "MB");
    const go = await use("render_video", { video, speed: "fast" }); assert.ok(!go.bad, go.text); console.log("terminal agent:", go.text);
    const r = await finish(video, join(W, "film.mp4")); console.log("terminal agent done:", r.took, "s,", r.asked, "status calls,", r.url.split("/").pop(), JSON.stringify(r.info));
    assert.ok(r.info.streams.some((s) => s.codec_type === "audio")); assert.equal(r.info.format.duration.slice(0, 4), "25.6");
  };
  await textAgent(); await terminalAgent();
  const u = await (await fetch(`${BASE}/usage`)).json(); console.log("usage:", JSON.stringify(u));
  assert.ok(u.total >= 8 && u.videos.rendered >= 2 && u.videos.seconds >= 29 && u.tools.render_video >= 4 && u.days.at(-1).n === u.total && u.since);
  console.log("ALL GOOD");
}
