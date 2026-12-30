import { CORS, fileName, isId, mcp } from "./mcp.ts";
import { render, type Env } from "./video.ts";
export { Desk, Video } from "./video.ts";

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { ...CORS, "cache-control": "no-store" } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url), [, first, id, last, more] = url.pathname.split("/");
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/mcp") return mcp(req, env, url.origin);
    if (url.pathname === "/usage" && req.method === "GET") return Response.json(await env.DESK.getByName("desk").usage(), { headers: { ...CORS, "cache-control": "public, max-age=60" } });
    if (first !== "v" || !isId(id) || !last || more !== undefined) return json(404, { error: "Not found" });
    const video = env.VIDEO.getByName(id);
    if (last === "files") {
      if (req.method !== "PUT" && req.method !== "POST") return json(405, { error: "Send the project as tar.gz with PUT." });
      if (!req.body) return json(400, { error: "The upload was empty." });
      const r = await video.upload(req.body);
      return "error" in r ? json(400, r) : json(200, { ok: true, ...r, next: "render_video" });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(405, { error: "Use GET." });
    const s = await video.status(id, 0);
    if (!s || s.state !== "done" || last !== fileName(s.title)) return json(404, { error: "No finished video here." });
    const headers = { ...CORS, "content-type": "video/mp4", "content-disposition": `attachment; filename="${fileName(s.title)}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
    if (req.method === "HEAD") return new Response(null, { headers });
    const r = await render(env, `${id}/file`);
    return r.ok ? new Response(r.body, { headers }) : json(502, { error: "The video could not be read. Try again." });
  },
} satisfies ExportedHandler<Env>;
