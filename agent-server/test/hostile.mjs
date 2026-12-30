// Tries to misuse the running server. Needs the same two servers as flow.mjs. node test/hostile.mjs
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { rpc, use } from "./flow.mjs";
const BASE = "http://127.0.0.1:8790", CODE = "laptop-invite-only", ROOT = (s) => `<!doctype html><html><body style="margin:0"><div data-composition-id="main" data-start="0" data-duration="${s}" data-width="640" data-height="360" data-fps="30" style="width:640px;height:360px;background:#141d2b">`;
const open = async (title = "t") => (await use("create_video", { title, invite_code: CODE })).data;
const send = (video, html) => use("add_files", { video, files: [{ path: "index.html", text: html }] });
const wait = async (video, s = 60) => { let r; const t = Date.now(); do r = await use("video_status", { video, wait_seconds: 10 }); while (r.data?.state === "rendering" && Date.now() - t < s * 1000); return r; };
const say = (k, v) => console.log(`${k}: ${String(v).replace(/\n/g, " ").slice(0, 230)}`);

for (const c of ["wrong-code-123", "laptop", "laptop-invite-only,"]) assert.ok((await use("create_video", { title: "x", invite_code: c })).bad, c);
for (const v of ["", "../desk", "v-" + "0".repeat(32), "V-" + "a".repeat(32), "desk"]) { const r = await use("video_status", { video: v }); assert.ok(r.bad, v); }
say("unknown video", (await use("render_video", { video: "v-" + "0".repeat(32) })).text);
assert.equal((await rpc("tools/call", { name: "__proto__" })).error.code, -32602);
assert.match((await use("create_video", { title: "x", invite_code: CODE, constructor: 1 })).text, /not a known argument/);
assert.match((await use("create_video", { title: 5, invite_code: CODE })).text, /must be string/);
for (const [m, b, want] of [["GET", undefined, 405], ["POST", "{nope", 400], ["POST", "[]", 400], ["POST", '{"jsonrpc":"2.0","method":"notifications/initialized"}', 202], ["POST", "x".repeat(12_100_000), 413]]) assert.equal((await fetch(`${BASE}/mcp`, { method: m, body: b })).status, want, `${m} ${want}`);
console.log("wrong codes, ids and broken calls: refused");

const a = await open('My "film"\r\nSet-Cookie: x=1 <b>');
const put = async (body) => { const r = await fetch(a.upload_url, { method: "PUT", body }); return [r.status, (await r.json()).error]; };
say("not a pack", await put("hello")); say("bomb", await put(gzipSync(Buffer.alloc(300_000_000))));
assert.ok((await use("add_files", { video: a.video, files: [{ path: "../../x", text: "a" }] })).bad);
assert.ok((await use("add_files", { video: a.video, files: [{ path: "a.png", base64: "%%%" }] })).bad);
for (const f of ["x.mp4", "my-film.mp4", "files", "..%2f..%2ftemplate"]) assert.ok([404, 405].includes((await fetch(`${BASE}/v/${a.video}/${f}`)).status), f);

const crash = async () => { await send(a.video, `${ROOT(2)}</div><script>throw new Error("boom from the page")</script></body></html>`); const g = await use("render_video", { video: a.video }); if (g.bad) return say("page with an error", g.text); const r = await wait(a.video); say(`page with an error -> ${r.data.state}`, r.text); if (r.data.download_url) { const h = await fetch(r.data.download_url); say("file name header", h.headers.get("content-disposition")); assert.equal(h.headers.get("set-cookie"), null); await h.body.cancel(); } };
const stuck = async () => { const b = await open("stuck"); await send(b.video, `${ROOT(2)}</div><script>while(true){}</script></body></html>`); assert.ok(!(await use("render_video", { video: b.video })).bad); await new Promise((r) => setTimeout(r, 6000)); say("endless page after 6 s", (await use("video_status", { video: b.video })).text); assert.ok((await use("add_files", { video: b.video, files: [{ path: "a.txt", text: "x" }] })).bad); say("cancel", (await use("cancel_video", { video: b.video })).text); const s = await use("video_status", { video: b.video }); assert.equal(s.data.state, "cancelled"); return b; };
await Promise.all([crash(), stuck()]);

// five orders at once, only three places; two calls for the same video must start one render only
const many = await Promise.all(Array.from({ length: 5 }, (_, i) => open(`many ${i}`)));
await Promise.all(many.map((m) => send(m.video, `${ROOT(1)}</div></body></html>`)));
const got = await Promise.all([...many, many[0]].map((m) => use("render_video", { video: m.video })));
const started = got.filter((g) => !g.bad).length; console.log("five orders and one double call at once:", started, "started"); assert.equal(started, 3);
say("the others hear", got.find((g) => g.bad).text);
const ends = await Promise.all(many.filter((_, i) => !got[i].bad || (i === 0 && !got[5].bad)).map((m) => wait(m.video, 90)));
console.log("those three:", ends.map((e) => e.data.state).join(", ")); assert.ok(ends.every((e) => e.data.state === "done"));
const late = many[got.findIndex((g, i) => i > 0 && i < 5 && g.bad)]; const again = await use("render_video", { video: late.video }); assert.ok(!again.bad, again.text); assert.equal((await wait(late.video)).data.state, "done"); console.log("a refused one, tried again: done");
// the same video rendered twice must give the new picture, not the old one
await send(late.video, `${ROOT(2)}</div></body></html>`); assert.ok(!(await use("render_video", { video: late.video })).bad); const two = await wait(late.video); const size = await (await fetch(two.data.download_url)).arrayBuffer(); console.log("rendered again after a change:", two.data.state, size.byteLength, "bytes");
console.log("ALL GOOD");
