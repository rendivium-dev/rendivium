// Connects with the official MCP client. SDKDIR=folder of @modelcontextprotocol/sdk node test/client.mjs
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const get = (p) => import(pathToFileURL(`${process.env.SDKDIR}/dist/esm/client/${p}.js`));
const { Client } = await get("index"), { StreamableHTTPClientTransport } = await get("streamableHttp");
const c = new Client({ name: "check", version: "1.0.0" });
await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:8790/mcp")));
const { tools } = await c.listTools(); assert.equal(tools.length, 6);
const made = await c.callTool({ name: "create_video", arguments: { title: "client check", invite_code: "laptop-invite-only" } }), video = made.structuredContent.video;
await c.callTool({ name: "add_files", arguments: { video, files: [{ path: "index.html", text: '<!doctype html><html><body><div data-composition-id="main" data-start="0" data-duration="1" data-width="640" data-height="360"></div><script>nope()</script></body></html>' }] } });
console.log((await c.callTool({ name: "render_video", arguments: { video } })).content[0].text);
let s; do s = await c.callTool({ name: "video_status", arguments: { video, wait_seconds: 20 } }); while (s.structuredContent.state === "rendering");
console.log(s.structuredContent.state, "|", s.content[0].text); await c.close(); console.log("official client: good");
