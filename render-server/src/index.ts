import { DurableObject } from "cloudflare:workers";
import setup from "./setup.sh";
import render from "./render.sh";
import quote from "./quote.sh";
import join from "./join.sh";

type Env = { BOX: DurableObjectNamespace<RenderBox>; ADMIN_TOKEN: string };
type Mode = "build" | "wake" | "quote" | "render" | "kilat" | "join";
type Part = { start: number; end: number } | null;
type Snapshot = { id: string; size: number };

const SIZES = {
  "12": "standard-4",
  "24": { vcpu: 8, memoryMib: 24576, diskMb: 20000 },
} as const;
type Size = keyof typeof SIZES;

const TEMPLATE = "template";
const HARD_STOP_MS = 20 * 60_000;
const IDLE_STOP_MS = 5 * 60_000;
const START_LIMIT_MS = 120_000;
const CHECK_MS = 2_000;
const FILE_PART = 1_000_000;
const KILAT_BOXES = 4;
const KILAT_MIN_S = 60;
const KILAT_MAX_S = 180;
const PROJECT_MAX = 40_000_000;

export class RenderBox extends DurableObject<Env> {
  private get box() {
    return this.ctx.container!;
  }

  /** Starts the box. Without a snapshot it is the plain image with internet; with one it is offline. */
  async begin(mode: Mode, size: Size, snapshot: Snapshot | null, project: ReadableStream | null, part: Part = null) {
    if (this.box.running) return { error: "already running" };
    await this.clear();
    const startedAt = Date.now();
    await this.ctx.storage.put({ mode, size, part, startedAt, state: "starting" });
    try {
      await this.switchOn(size, snapshot, startedAt);
      const readyMs = Date.now() - startedAt;
      if (project) await this.unpack(project);
      const target = project ? "/work/p" : "/opt/smoke";
      const script = mode === "build" ? setup : mode === "quote" ? quote : render;
      await this.launch(script, part ? `${target} ${part.start} ${part.end}` : target);
      await this.ctx.storage.put({ readyMs, launchedMs: Date.now() - startedAt, state: "running" });
      await this.ctx.storage.setAlarm(Date.now() + CHECK_MS);
      return { ok: true, readyMs };
    } catch (e) {
      await this.finish("failed", { error: String(e) });
      return { error: String(e) };
    }
  }

  private async switchOn(size: Size, snapshot: Snapshot | null, startedAt: number) {
    const common = { entrypoint: ["sleep", "infinity"], instance: SIZES[size] };
    this.box.start(
      snapshot
        ? { ...common, containerSnapshot: { id: snapshot.id }, enableInternet: false }
        : { ...common, image: "cloudflare/debian-trixie", enableInternet: true },
    );
    this.ctx.waitUntil(this.box.monitor().catch((e) => this.ctx.storage.put("exit", String(e))));
    await this.untilReady(startedAt);
    await this.box.setInactivityTimeout(IDLE_STOP_MS);
  }

  /** Kilat: four boxes render a quarter each; this object watches them, then switches on one box that joins the parts. */
  async kilat(name: string, size: Size, snapshot: Snapshot, project: ReadableStream, seconds: number) {
    if (this.box.running || (await this.ctx.storage.get("state")) === "running") return { error: "already running" };
    await this.clear();
    const startedAt = Date.now();
    const parts = Array.from({ length: KILAT_BOXES }, (_, i) => `${name}-p${i + 1}`);
    await this.ctx.storage.put({ mode: "kilat", size, seconds, template: snapshot, parts, startedAt, state: "running" });
    // Watching starts once all four have begun; until then only the hard stop is set, so an older job of the same name is never read.
    await this.ctx.storage.setAlarm(Date.now() + HARD_STOP_MS);
    const pack = await new Response(project).arrayBuffer();
    if (pack.byteLength > PROJECT_MAX) {
      await this.finish("failed", { error: "project is too big" });
      return { error: "project is too big" };
    }
    const cut = (i: number) => Math.round((seconds * i) / KILAT_BOXES);
    const begun = await Promise.all(
      parts.map((p, i) => this.env.BOX.getByName(p).begin("render", size, snapshot, new Response(pack).body, { start: cut(i), end: cut(i + 1) })),
    );
    const bad = begun.find((b) => "error" in b);
    if (bad) {
      await this.kill("failed");
      return bad;
    }
    await this.ctx.storage.put("launchedMs", Date.now() - startedAt);
    await this.ctx.storage.setAlarm(Date.now() + CHECK_MS);
    return { ok: true, parts };
  }

  /** Runs on the alarm while the parts render. */
  private async watchParts() {
    const { parts, template, startedAt } = Object.fromEntries(await this.ctx.storage.get(["parts", "template", "startedAt"])) as { parts: string[]; template: Snapshot; startedAt: number };
    const boxes = parts.map((p) => this.env.BOX.getByName(p));
    const now = await Promise.all(boxes.map((b) => b.brief()));
    const broken = now.find((b) => b.state && !["starting", "running", "done"].includes(b.state));
    if (broken || Date.now() - startedAt > HARD_STOP_MS) {
      await this.kill(broken ? "failed" : "too slow");
      return;
    }
    if (!now.every((b) => b.state === "done" && b.awakeMs)) return this.ctx.storage.setAlarm(Date.now() + CHECK_MS);

    const joinAt = Date.now();
    await this.ctx.storage.put({ mode: "join", partsMs: joinAt - startedAt, joinAt, partRuns: now });
    try {
      await this.switchOn("12", template, joinAt);
      await this.sh("mkdir -p /work/parts");
      for (const [i, b] of boxes.entries()) {
        const got = await (await this.box.exec(["bash", "-c", `cat > /work/parts/${i + 1}.mp4`], { stdin: await b.file("v") })).output();
        if (got.exitCode !== 0) throw new Error(`part ${i + 1} did not arrive`);
      }
      await this.launch(join, "");
      await this.ctx.storage.put("joinLaunchedMs", Date.now() - joinAt);
      await this.ctx.storage.setAlarm(Date.now() + CHECK_MS);
    } catch (e) {
      await this.finish("failed", { error: String(e) });
    }
  }

  async brief() {
    const s = Object.fromEntries(await this.ctx.storage.get(["state", "awakeMs", "result", "error"])) as { state?: string; awakeMs?: number; result?: string; error?: string };
    return { ...s, live: this.box.running };
  }

  private async untilReady(startedAt: number) {
    for (;;) {
      try {
        if ((await (await this.box.exec(["true"])).exitCode) === 0) return;
      } catch (e) {
        if (Date.now() - startedAt > START_LIMIT_MS) throw e;
      }
      await scheduler.wait(100);
    }
  }

  private async unpack(project: ReadableStream) {
    const tar = await this.box.exec(["bash", "-c", "rm -rf /work/p && mkdir -p /work/p && tar xz --no-same-owner -C /work/p"], { stdin: project });
    const out = await tar.output();
    if (out.exitCode !== 0) throw new Error(`unpack: ${new TextDecoder().decode(out.stderr).slice(0, 300)}`);
  }

  private launch(script: string, arg: string) {
    return this.sh(`cat > /job.sh <<'JOB'\n${script}\nJOB\nrm -f /result.json; nohup bash /job.sh ${arg} > /job.log 2>&1 &`);
  }

  private async sh(cmd: string) {
    const out = await (await this.box.exec(["bash", "-c", cmd])).output();
    return new TextDecoder().decode(out.stdout).trim();
  }

  async alarm() {
    const { mode, startedAt } = Object.fromEntries(await this.ctx.storage.get(["mode", "startedAt"])) as { mode: Mode; startedAt: number };
    if (mode === "kilat") return this.watchParts();
    if (!this.box.running) return this.finish("died");
    const result = await this.sh("cat /result.json 2>/dev/null");
    if (!result) {
      if (Date.now() - startedAt > HARD_STOP_MS) return this.finish("too slow", { log: await this.log() });
      return this.ctx.storage.setAlarm(Date.now() + CHECK_MS);
    }
    const doneMs = Date.now() - startedAt;
    const log = await this.log();
    if (result.includes("failed")) return this.finish("failed", { result, log });
    if (mode === "build") {
      const snapshot = await this.box.snapshotContainer({ name: "hyperframes" });
      return this.finish("done", { result, log, doneMs, snapshot, snapshotMs: Date.now() - startedAt - doneMs });
    }
    if (mode !== "quote") await this.keepFile("/work/out.mp4", "v");
    if (mode === "join") await this.keepFile("/work/phone.mp4", "p");
    return this.finish("done", { result, log, doneMs });
  }

  private log() {
    return this.sh("tail -c 1500 /job.log");
  }

  private async keepFile(path: string, kind: "v" | "p") {
    const size = Number(await this.sh(`stat -c %s ${path}`));
    // Read in pieces, so a big video never sits in memory whole.
    for (let i = 0; i * FILE_PART < size; i++) {
      const { stdout } = await (await this.box.exec(["dd", `if=${path}`, `bs=${FILE_PART}`, `skip=${i}`, "count=1", "status=none"])).output();
      if (stdout.byteLength !== Math.min(FILE_PART, size - i * FILE_PART)) throw new Error(`part ${i} is short`);
      await this.ctx.storage.put(`f:${kind}:${String(i).padStart(4, "0")}`, stdout);
    }
  }

  private async finish(state: string, more: Record<string, unknown> = {}) {
    if (this.box.running) await this.box.destroy();
    const startedAt = (await this.ctx.storage.get<number>("startedAt")) ?? Date.now();
    const joinAt = await this.ctx.storage.get<number>("joinAt");
    await this.ctx.storage.put({ ...more, state, awakeMs: Date.now() - startedAt, ...(joinAt ? { joinAwakeMs: Date.now() - joinAt } : {}) });
  }

  /** Forgets the last job but never the saved snapshot. */
  private async clear() {
    const keep = await this.ctx.storage.get<Snapshot>("snapshot");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (keep) await this.ctx.storage.put("snapshot", keep);
  }

  async snapshot() {
    return (await this.ctx.storage.get<Snapshot>("snapshot")) ?? null;
  }

  async file(kind: "v" | "p") {
    // Streamed one part at a time: a single reply is limited to 32 MiB.
    const { storage } = this.ctx;
    let i = 0;
    return new ReadableStream({
      type: "bytes",
      async pull(out: ReadableByteStreamController) {
        const part = await storage.get<ArrayBuffer>(`f:${kind}:${String(i++).padStart(4, "0")}`);
        if (part) out.enqueue(new Uint8Array(part));
        else {
          out.close();
          out.byobRequest?.respond(0);
        }
      },
    });
  }

  async kill(state = "killed") {
    await this.ctx.storage.deleteAlarm();
    const parts = (await this.ctx.storage.get<string[]>("parts")) ?? [];
    await Promise.all(parts.map((p) => this.env.BOX.getByName(p).kill()));
    await this.finish(state);
    return { ok: true };
  }

  async status() {
    const head = await this.ctx.storage.list({ end: "f:" });
    const tail = await this.ctx.storage.list({ start: "f;" });
    const saved = Object.fromEntries([...head, ...tail]);
    const log = this.box.running && saved.state === "running" ? await this.log().catch(() => "") : saved.log;
    return { ...saved, log, live: this.box.running };
  }
}

const same = (a: string, b: string) => {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const [, , name = "", action] = url.pathname.split("/");
    if (!env.ADMIN_TOKEN || !same(request.headers.get("authorization") ?? "", `Bearer ${env.ADMIN_TOKEN}`)) return new Response("forbidden", { status: 403 });
    if (!/^[a-z0-9-]{3,40}$/.test(name)) return new Response("bad name", { status: 400 });
    const box = env.BOX.getByName(name);
    if (request.method === "GET") {
      if (action === "file") return new Response(await box.file(url.searchParams.get("copy") === "phone" ? "p" : "v"), { headers: { "content-type": "video/mp4" } });
      return Response.json(await box.status());
    }
    if (action === "kill") return Response.json(await box.kill());
    if (action === "build") return name === TEMPLATE ? Response.json(await box.begin("build", "12", null, null)) : new Response("bad name", { status: 400 });
    if (action !== "wake" && action !== "quote" && action !== "render" && action !== "kilat") return new Response("not found", { status: 404 });

    const size = url.searchParams.get("size") ?? "12";
    if (!(size in SIZES)) return new Response("bad size", { status: 400 });
    if (name === TEMPLATE) return new Response("bad name", { status: 400 });
    const needsProject = action !== "wake";
    if (needsProject && !request.body) return new Response("send the project as tar.gz", { status: 400 });
    const snapshot = await env.BOX.getByName(TEMPLATE).snapshot();
    if (!snapshot) return new Response("no snapshot yet", { status: 409 });
    if (action === "kilat") {
      const seconds = Number(url.searchParams.get("seconds"));
      if (!(seconds >= KILAT_MIN_S && seconds <= KILAT_MAX_S)) return new Response(`Kilat takes ${KILAT_MIN_S} to ${KILAT_MAX_S} seconds`, { status: 400 });
      return snapshot ? Response.json(await box.kilat(name, size as Size, snapshot, request.body!, seconds)) : new Response("no template", { status: 409 });
    }
    const start = Number(url.searchParams.get("start") ?? 0);
    const end = Number(url.searchParams.get("end") ?? 0);
    if (!(start >= 0 && end >= 0 && end <= 600) || (end > 0 && end <= start)) return new Response("bad part", { status: 400 });
    return Response.json(await box.begin(action, size as Size, snapshot, needsProject ? request.body : null, end ? { start, end } : null));
  },
};
