// The free video, as an agent with no code and no wallet meets it. Needs the same two servers as flow.mjs, and a fresh day: delete .wrangler/ first.
// node test/free.mjs
import assert from "node:assert/strict";
import { rpc, use } from "./flow.mjs";
const page = (s, w = 1280, h = 720, fps = 30) => `<!doctype html><html><body style="margin:0"><div data-composition-id="main" data-start="0" data-duration="${s}" data-width="${w}" data-height="${h}" data-fps="${fps}" data-no-timeline style="width:${w}px;height:${h}px;background:#0f1812;color:#3ddb35;font:120px Georgia,serif;display:grid;place-content:center">Free</div></body></html>`;
const send = (video, html) => use("add_files", { video, files: [{ path: "index.html", text: html }] });
const say = (k, v) => console.log(`${k}: ${String(v).replace(/\n/g, " ").slice(0, 260)}`);

const tools = (await rpc("tools/list")).result.tools, create = tools.find((t) => t.name === "create_video");
assert.deepEqual(create.inputSchema.required, ["title"]);
const a = await use("create_video", { title: "My free video" }); assert.ok(!a.bad, a.text); assert.equal(a.data.free, true); say("opened without a code", a.text);
const v = a.data.video;

await send(v, page(20)); let r = await use("render_video", { video: v }); assert.ok(r.bad); assert.match(r.text, /up to 10 seconds/); say("20 seconds", r.text);
await send(v, page(5, 2560, 1440, 60)); r = await use("render_video", { video: v, speed: "fast" }); assert.ok(r.bad); assert.match(r.text, /1920 x 1080[\s\S]*30 fps[\s\S]*standard speed/); say("too large, too fast", r.text);

// a render that is stopped must not use the free video up
await send(v, page(2).replace("</div>", "</div><script>while(true){}</script>")); r = await use("render_video", { video: v }); assert.ok(!r.bad, r.text);
await new Promise((d) => setTimeout(d, 5000)); assert.ok(!(await use("cancel_video", { video: v })).bad); console.log("endless page: stopped");

await send(v, page(10, 1920, 1080)); r = await use("render_video", { video: v }); assert.ok(!r.bad, r.text); say("10 s at 1080p", r.text);
let s; const t = Date.now(); do s = await use("video_status", { video: v, wait_seconds: 25 }); while (s.data?.state === "rendering" && Date.now() - t < 240_000);
assert.equal(s.data.state, "done", s.text); const f = await fetch(s.data.download_url); assert.equal(f.status, 200); const size = (await f.arrayBuffer()).byteLength; assert.ok(size > 5000); say("done", `${s.data.render_seconds} s, ${size} bytes`);

const again = await use("create_video", { title: "A second one" }); assert.ok(again.bad); assert.match(again.text, /already made/); say("second free video the same day", again.text);
const more = await use("render_video", { video: v }); assert.ok(more.bad); assert.match(more.text, /already made/); say("render the first one again", more.text);
const paid = await use("create_video", { title: "With a code", invite_code: "laptop-invite-only" }); assert.ok(!paid.bad); assert.equal(paid.data.free, false); console.log("with an invite code: still opens, not marked free");
console.log("ALL GOOD");
