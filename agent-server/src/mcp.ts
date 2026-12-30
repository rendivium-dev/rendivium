// MCP over "Streamable HTTP", stateless: every POST gets one JSON answer. Same shape as our Equito server.
import { GUIDE, INSTRUCTIONS } from "./guide.ts";
import { FREE } from "./check.ts";
import type { Env, Speed, Video } from "./video.ts";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BODY = 12_000_000;
export const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type, accept, authorization, mcp-protocol-version, mcp-session-id", "access-control-max-age": "86400" };

type Prop = { type: string; description: string; enum?: string[]; items?: unknown; maxLength?: number; minimum?: number; maximum?: number };
const VIDEO_ID: Prop = { type: "string", description: "The video id from create_video. Keep it private: whoever has it can see and change this video." };
const tool = (name: string, title: string, description: string, properties: Record<string, Prop>, required: string[], hints: Record<string, boolean>) => ({ name, title, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations: { title, openWorldHint: false, ...hints } });
export const TOOLS = [
  tool("video_guide", "How to write a video", "How to write a video that Rendivium can render, with a complete small example. Read it once before writing your first video.", {}, [], { readOnlyHint: true }),
  tool("create_video", "Start a new video", `Opens a new video and returns its id, plus an upload link for agents with a terminal. Without an invite code it opens the free video: one a day, up to ${FREE.seconds} seconds, 1920 x 1080, ${FREE.fps} fps.`, { title: { type: "string", description: "A short name; also used as the file name.", maxLength: 80 }, invite_code: { type: "string", description: "Optional. The invite code the user got from Rendivium, for videos beyond the free one. Leave it out for the free video.", maxLength: 200 } }, ["title"], { readOnlyHint: false, destructiveHint: false }),
  tool("add_files", "Send files as text", "Sends files straight in this call, for agents without a terminal. Text files in `text`, small pictures or fonts in `base64`. Sending the same path again replaces that file. Up to 8 MB per call.", { video: VIDEO_ID, files: { type: "array", description: "The files.", items: { type: "object", properties: { path: { type: "string", description: "For example index.html or assets/logo.png" }, text: { type: "string" }, base64: { type: "string" } }, required: ["path"], additionalProperties: false } } }, ["video", "files"], { readOnlyHint: false, destructiveHint: false, idempotentHint: true }),
  tool("render_video", "Render the video", "Checks the project and starts the render. If something is wrong it lists what to fix and nothing is rendered.", { video: VIDEO_ID, speed: { type: "string", enum: ["standard", "fast"], description: "standard (default) or fast, which uses a server twice as large." } }, ["video"], { readOnlyHint: false, destructiveHint: false }),
  tool("video_status", "Check the video", "Says how far the render is, and gives the download link when it is done.", { video: VIDEO_ID, wait_seconds: { type: "integer", minimum: 0, maximum: 25, description: "Wait up to this many seconds for the render to finish before answering. Use 25 to avoid asking often." } }, ["video"], { readOnlyHint: true }),
  tool("cancel_video", "Stop the render", "Stops a render that is running. The files stay.", { video: VIDEO_ID }, ["video"], { readOnlyHint: false, destructiveHint: true }),
];

type Result = { content: { type: "text"; text: string }[]; structuredContent?: unknown; isError?: boolean };
const say = (text: string, data?: unknown): Result => ({ content: [{ type: "text", text }], ...(data ? { structuredContent: data } : {}) });
const no = (text: string): Result => ({ content: [{ type: "text", text }], isError: true });

export const isId = (s: unknown): s is string => typeof s === "string" && /^v-[a-f0-9]{32}$/.test(s);
export const fileName = (title: string) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "video"}.mp4`;

async function invited(env: Env, code: string) {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const mine = await hash(code.trim());
  let ok = false;
  for (const c of (env.INVITE_CODES ?? "").split(",").map((s) => s.trim()).filter((s) => s.length >= 8)) if (crypto.subtle.timingSafeEqual(mine, await hash(c))) ok = true;
  return ok;
}

function wrong(t: (typeof TOOLS)[number], args: Record<string, unknown>): string | null {
  const props = t.inputSchema.properties;
  for (const k of t.inputSchema.required) if (args[k] === undefined) return `${k} is required`;
  for (const [k, v] of Object.entries(args)) {
    const p = Object.hasOwn(props, k) ? props[k] : null;
    if (!p) return `${k} is not a known argument`;
    if (p.type === "array" ? !Array.isArray(v) : p.type === "integer" ? !Number.isInteger(v) : typeof v !== p.type) return `${k} must be ${p.type}`;
    if (p.enum && !p.enum.includes(v as string)) return `${k} must be one of ${p.enum.join(", ")}`;
    if (p.maxLength && (v as string).length > p.maxLength) return `${k} is longer than ${p.maxLength} characters`;
    if (typeof v === "number" && (v < (p.minimum ?? -Infinity) || v > (p.maximum ?? Infinity))) return `${k} must be ${p.minimum} to ${p.maximum}`;
  }
  return null;
}

/** A mark for the caller that changes every day and cannot be turned back into an address. */
async function caller(req: Request) {
  const from = req.headers.get("cf-connecting-ip") ?? "local", day = new Date().toISOString().slice(0, 10);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`rendivium free ${day} ${from}`)));
  return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function call(name: string, a: Record<string, any>, env: Env, origin: string, who: () => Promise<string>): Promise<Result> {
  if (name === "video_guide") return say(GUIDE);
  if (name === "create_video") {
    const coded = typeof a.invite_code === "string" && a.invite_code.trim() !== "";
    if (coded && !(await invited(env, a.invite_code))) return no("This invite code is not valid. Ask the user for their code, or leave invite_code out to make the free video.");
    const free = coded ? undefined : await who();
    const place = await env.DESK.getByName("desk").open(free);
    if ("error" in place) return no(place.error!);
    const video = `v-${[...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    const made = await env.VIDEO.getByName(video).create(a.title.replace(/[\x00-\x1f\x7f]/g, " ").trim() || "video", free);
    if ("error" in made) return no(made.error!);
    const upload = `${origin}/v/${video}/files`;
    return say(`Video id: ${video}\n\nSend the project one of two ways:\n1. With a terminal, from inside the project folder:\n   tar -czf - . | curl -sS -X PUT --data-binary @- "${upload}"\n2. Without a terminal: call add_files.\n\nThen call render_video. The id and the link work for 24 hours; keep them private.${free ? `\n\nThis is the free video: up to ${FREE.seconds} seconds, 1920 x 1080, ${FREE.fps} fps, standard speed, one finished video a day.` : ""}`, { video, upload_url: upload, works_for_hours: 24, free: !!free, ...(free ? { max_seconds: FREE.seconds, max_width: 1920, max_height: 1080, max_fps: FREE.fps } : {}) });
  }
  if (!isId(a.video)) return no("That is not a video id. Use the id from create_video.");
  const video: DurableObjectStub<Video> = env.VIDEO.getByName(a.video);
  if (name === "add_files") {
    if (!a.files.length || a.files.length > 100) return no("Send 1 to 100 files per call.");
    const files: { path: string; data: Uint8Array }[] = [];
    let total = 0;
    for (const f of a.files) {
      if (!f || typeof f !== "object" || typeof f.path !== "string" || (typeof f.text === "string") === (typeof f.base64 === "string")) return no("Every file needs a path and either text or base64, not both.");
      let data: Uint8Array;
      if (typeof f.text === "string") data = new TextEncoder().encode(f.text);
      else try { data = Uint8Array.from(atob(f.base64.replace(/^data:[^,]*,/, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0)); } catch { return no(`${f.path.slice(0, 80)}: the base64 text is broken.`); }
      if ((total += data.length) > 8_000_000) return no("More than 8 MB in one call. Split it over several calls, or use the upload link.");
      files.push({ path: f.path, data });
    }
    const r = await video.add(files);
    return "error" in r ? no(r.error!) : say(`Saved. The project now has ${r.count} file(s), ${(r.bytes / 1e6).toFixed(2)} MB. Next: render_video.`, r);
  }
  if (name === "render_video") {
    const r = await video.start(a.video, (a.speed ?? "standard") as Speed);
    if ("problems" in r && r.problems) return no(`Nothing was rendered. Fix this first:\n- ${r.problems.join("\n- ")}`);
    if ("error" in r) return no(r.error!);
    const f = r.facts!;
    return say(`Rendering started: ${f.seconds} seconds, ${f.width} x ${f.height}, ${f.fps} fps. Call video_status with wait_seconds 25 until it is done.`, { video: a.video, state: "rendering", ...f });
  }
  if (name === "cancel_video") { const r = await video.cancel(a.video); return "error" in r ? no(r.error!) : say("Stopped. Your files are still there."); }
  const s = await video.status(a.video, a.wait_seconds ?? 0);
  if (!s) return no("No such video. Videos are kept for 24 hours after create_video.");
  const out: Record<string, unknown> = { video: a.video, title: s.title, state: s.state, files: s.project.count };
  if (s.state === "open") return say(`Not rendered yet. The project has ${s.project.count} file(s).`, out);
  if (s.state === "cancelled") return say("This render was stopped. Call render_video to start again.", out);
  if (s.state === "failed") return { ...no(s.why ?? "The render failed."), structuredContent: { ...out, why: s.why } };
  const took = Math.round(((s.doneAt ?? Date.now()) - s.renderAt!) / 1000);
  if (s.state === "rendering") return say(`Rendering, ${took} seconds so far${s.frames ? `, ${s.frames[0]} of ${s.frames[1]} frames drawn` : ""}. Call video_status again.`, { ...out, seconds_so_far: took, ...(s.frames ? { frames_done: s.frames[0], frames_total: s.frames[1] } : {}) });
  const url = `${origin}/v/${a.video}/${fileName(s.title)}`, until = new Date(s.expiresAt).toISOString();
  return say(`Done in ${took} seconds. Download the MP4: ${url}\nThe link works until ${until}. Give it to the user or save the file now.`, { ...out, download_url: url, download_until: until, render_seconds: took });
}

const ok = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function answer(raw: any, env: Env, origin: string, who: () => Promise<string>): Promise<object | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.jsonrpc !== "2.0") return err(null, -32600, "Invalid Request");
  const id = typeof raw.id === "string" || typeof raw.id === "number" ? raw.id : null;
  if (typeof raw.method !== "string") return "result" in raw || "error" in raw ? null : err(id, -32600, "Invalid Request");
  if (raw.id === undefined) return null;
  const p = raw.params && typeof raw.params === "object" ? raw.params : {};
  try {
    if (raw.method === "initialize") return ok(id, { protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "rendivium", title: "Rendivium", version: "0.2.0" }, instructions: INSTRUCTIONS });
    if (raw.method === "ping") return ok(id, {});
    if (raw.method === "tools/list") return ok(id, { tools: TOOLS });
    if (raw.method !== "tools/call") return err(id, -32601, "Method not found");
    const t = TOOLS.find((x) => x.name === p.name);
    if (!t) return err(id, -32602, "Unknown tool");
    const args = p.arguments ?? {};
    if (typeof args !== "object" || Array.isArray(args)) return err(id, -32602, "arguments must be an object");
    const bad = wrong(t, args);
    await env.DESK.getByName("desk").note(t.name).catch((e) => console.error("count", String(e)));
    return ok(id, bad ? no(`Invalid arguments: ${bad}.`) : await call(t.name, args, env, origin, who));
  } catch (e) {
    console.error("mcp", raw.method, p.name, e instanceof Error ? e.stack : String(e));
    return err(id, -32603, "Internal error");
  }
}

const reply = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(status === 405 ? { allow: "POST" } : {}) } });

export async function mcp(req: Request, env: Env, origin: string) {
  if (req.method !== "POST") return reply(405, err(null, -32600, "This server only takes POST at /mcp."));
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return reply(413, err(null, -32600, "The call is larger than 12 MB."));
  const parts: Uint8Array[] = [];
  let size = 0;
  if (req.body) for await (const c of req.body as unknown as AsyncIterable<Uint8Array>) { if ((size += c.length) > MAX_BODY) return reply(413, err(null, -32600, "The call is larger than 12 MB.")); parts.push(c); }
  const who = () => caller(req);
  let msg: unknown;
  try { msg = JSON.parse(await new Blob(parts).text()); } catch { return reply(400, err(null, -32700, "Parse error")); }
  if (Array.isArray(msg)) {
    if (!msg.length || msg.length > 20) return reply(400, err(null, -32600, "Invalid Request"));
    const out: object[] = [];
    for (const m of msg) { const o = await answer(m, env, origin, who); if (o) out.push(o); }
    return out.length ? reply(200, out) : reply(202, null);
  }
  const out = await answer(msg, env, origin, who);
  return out ? reply(200, out) : reply(202, null);
}
