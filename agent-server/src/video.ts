import { DurableObject } from "cloudflare:workers";
import { FREE, LIMITS, Refused, checkProject, freeProblems, cleanPath, readPack, tarEntry, type Facts } from "./check.ts";

export type Env = {
  VIDEO: DurableObjectNamespace<Video>;
  DESK: DurableObjectNamespace<Desk>;
  RENDER?: { fetch(r: Request): Promise<Response> };
  RENDER_URL?: string;
  RENDER_TOKEN: string;
  INVITE_CODES?: string;
  MAX_RUNNING: string;
  MAX_RENDERS_A_DAY: string;
  MAX_NEW_A_DAY: string;
  MAX_FREE_A_DAY: string;
  MAX_FREE_NEW_A_DAY: string;
};
export type Speed = "standard" | "fast";
type State = "open" | "rendering" | "done" | "failed" | "cancelled";
type Meta = { title: string; state: State; createdAt: number; expiresAt: number; speed?: Speed; facts?: Facts; renderAt?: number; doneAt?: number; launched?: boolean; misses?: number; why?: string; frames?: [number, number]; free?: string };

const CHUNK = 1_000_000;
const KEEP_MS = 24 * 3600_000;
const CHECK_MS = 5_000;
const START_MS = 4 * 60_000;
const GIVE_UP_MS = 25 * 60_000;
const FREE_GIVE_UP_MS = 5 * 60_000;
const TEXT_FILE = /\.(html?|css|m?js)$/i;

/** Asks the render server. In production through a service binding, on the laptop over http. */
export function render(env: Env, path: string, init: RequestInit = {}) {
  const req = new Request(`${env.RENDER ? "https://render" : env.RENDER_URL}/box/${path}`, { ...init, headers: { authorization: `Bearer ${env.RENDER_TOKEN}` } });
  return env.RENDER ? env.RENDER.fetch(req) : fetch(req);
}

/** One video order: its files, its state, and the watch over its render. */
export class Video extends DurableObject<Env> {
  private get store() { return this.ctx.storage; }
  private meta() { return this.store.get<Meta>("meta"); }
  private async save(m: Meta, more: Partial<Meta>) { const next = { ...m, ...more }; await this.store.put("meta", next); return next; }

  /** `free` is the caller's mark for a free video, absent for an invited one. */
  async create(title: string, free?: string) {
    if (await this.meta()) return { error: "This video exists already." };
    const now = Date.now();
    await this.store.put("meta", { title, state: "open", createdAt: now, expiresAt: now + KEEP_MS, ...(free ? { free } : {}) } satisfies Meta);
    await this.store.setAlarm(now + KEEP_MS);
    return { ok: true as const };
  }

  private async sizes() { return new Map([...(await this.store.list<number>({ prefix: "n:" }))].map(([k, v]) => [k.slice(2), v])); }

  private async drop(path?: string) {
    const keys = [...(await this.store.list({ prefix: path ? `b:${path}\0` : "b:" })).keys(), ...(path ? [`n:${path}`] : (await this.store.list({ prefix: "n:" })).keys())];
    for (let i = 0; i < keys.length; i += 128) await this.store.delete(keys.slice(i, i + 128));
  }

  private put(path: string, i: number, data: Uint8Array) { return this.store.put(`b:${path}\0${String(i).padStart(3, "0")}`, data); }

  private closed(m: Meta | undefined) {
    if (!m) return "No such video. Links stop working 24 hours after create_video.";
    if (m.state === "rendering") return "This video is rendering now. Wait for it or use cancel_video first.";
    return null;
  }

  /** A whole project as tar.gz. It replaces everything sent before. */
  async upload(pack: ReadableStream<Uint8Array>) {
    const no = this.closed(await this.meta());
    if (no) { await pack.cancel().catch(() => {}); return { error: no }; }
    await this.drop();
    try {
      await readPack(pack, CHUNK, (p, i, d) => this.put(p, i, d), (p, size) => this.store.put(`n:${p}`, size));
    } catch (e) {
      await this.drop();
      if (e instanceof Refused) return { error: e.message };
      throw e;
    }
    return this.list();
  }

  /** Single files, for agents without a terminal. */
  async add(files: { path: string; data: Uint8Array }[]) {
    const no = this.closed(await this.meta());
    if (no) return { error: no };
    const sizes = await this.sizes();
    try {
      const ready = files.map((f) => ({ path: cleanPath(f.path), data: f.data })).filter((f): f is { path: string; data: Uint8Array } => f.path !== null);
      for (const f of ready) sizes.set(f.path, f.data.length);
      if (sizes.size > LIMITS.files) throw new Refused(`Too many files. The limit is ${LIMITS.files}.`);
      if ([...sizes.values()].reduce((a, b) => a + b, 0) > LIMITS.totalBytes) throw new Refused(`The project is larger than ${LIMITS.totalBytes / 1e6} MB.`);
      for (const f of ready) {
        await this.drop(f.path);
        for (let i = 0; i * CHUNK < f.data.length; i++) await this.put(f.path, i, f.data.slice(i * CHUNK, (i + 1) * CHUNK));
        await this.store.put(`n:${f.path}`, f.data.length);
      }
    } catch (e) {
      if (e instanceof Refused) return { error: e.message };
      throw e;
    }
    return this.list();
  }

  private async list() { const s = await this.sizes(); return { files: [...s.keys()].slice(0, 40), count: s.size, bytes: [...s.values()].reduce((a, b) => a + b, 0) }; }

  private async *read(path: string) { for (const v of (await this.store.list<Uint8Array>({ prefix: `b:${path}\0` })).values()) yield v; }

  private async text(path: string) { const parts: Uint8Array[] = []; for await (const p of this.read(path)) parts.push(p); return new TextDecoder().decode(await new Blob(parts).arrayBuffer()); }

  private pack(sizes: Map<string, number>): ReadableStream<Uint8Array> {
    const self = this;
    async function* bytes() {
      for (const [path, size] of sizes) {
        yield* tarEntry(path, size);
        yield* self.read(path);
        if (size % 512) yield new Uint8Array(512 - (size % 512));
      }
      yield new Uint8Array(1024);
    }
    const it = bytes();
    return new ReadableStream<Uint8Array>({ async pull(c) { const { done, value } = await it.next(); if (done) c.close(); else c.enqueue(value); } }).pipeThrough(new CompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  }

  async start(id: string, speed: Speed) {
    let m = await this.meta();
    const no = this.closed(m);
    if (no || !m) return { error: no ?? "No such video." };
    const sizes = await this.sizes();
    if (!sizes.size) return { error: "No files yet. Send the project first." };
    const files = new Map<string, string | null>();
    for (const [p, size] of sizes) files.set(p, TEXT_FILE.test(p) && size < 3_000_000 ? await this.text(p) : null);
    const seen = checkProject(files);
    if ("problems" in seen) return { problems: seen.problems };
    if (m.free) { const small = freeProblems(seen.facts, speed); if (small.length) return { problems: small }; }
    // Taken before the first wait on the outside, so two calls at once cannot start two renders.
    m = await this.meta();
    if (this.closed(m) || !m) return { error: this.closed(m) ?? "No such video." };
    const before = m.state;
    m = await this.save(m, { state: "rendering", speed, facts: seen.facts, renderAt: Date.now(), doneAt: undefined, launched: false, misses: 0, why: undefined, frames: undefined });
    await this.store.setAlarm(Date.now() + CHECK_MS);
    const desk = this.env.DESK.getByName("desk"), place = await desk.take(id, m.free);
    if ("error" in place) { await this.save(m, { state: before === "rendering" ? "open" : before }); return place; }
    try {
      const r = await render(this.env, `${id}/render?size=${speed === "fast" ? 24 : 12}`, { method: "POST", body: this.pack(sizes) });
      const said = r.ok ? ((await r.json()) as { ok?: boolean; error?: string }) : { error: `render server answered ${r.status}` };
      if (!said.ok) throw new Error(said.error ?? "no answer");
    } catch (e) {
      console.error("start failed", id, String(e));
      await render(this.env, `${id}/kill`, { method: "POST" }).then((r) => r.body?.cancel()).catch(() => {});
      await this.end(id, m, "failed", "The render server could not start this video. Try render_video again in a minute.");
      return { error: "The render server could not start this video. Try render_video again in a minute." };
    }
    const now = await this.meta();
    if (now?.state === "rendering" && now.renderAt === m.renderAt) await this.save(now, { launched: true });
    return { facts: seen.facts };
  }

  private async end(id: string, m: Meta, state: State, why?: string) {
    await this.env.DESK.getByName("desk").give(id, state === "done" ? { seconds: m.facts?.seconds ?? 0, free: m.free } : undefined);
    await this.store.setAlarm(m.expiresAt);
    return this.save(m, { state, doneAt: Date.now(), why });
  }

  /** Looks at the render once and writes down what changed. */
  private async look(id: string) {
    const m = await this.meta();
    if (!m || m.state !== "rendering") return m;
    // Until the start is confirmed, the render server may still describe an older render of this video.
    if (!m.launched && Date.now() - (m.renderAt ?? 0) < START_MS) return m;
    let s: { state?: string; result?: string; log?: string; error?: string };
    try {
      const r = await render(this.env, id);
      if (!r.ok) throw new Error(String(r.status));
      s = await r.json();
    } catch (e) {
      if ((m.misses ?? 0) >= 12) return this.end(id, m, "failed", "Lost contact with the render server. Try render_video again.");
      return this.save(m, { misses: (m.misses ?? 0) + 1 });
    }
    const now = await this.meta();   // it may have been cancelled while we were asking
    if (!now || now.state !== "rendering" || now.renderAt !== m.renderAt) return now;
    if (s.state === "done") return this.end(id, now, "done");
    if (s.state && !["starting", "running"].includes(s.state)) return this.end(id, now, "failed", s.state === "too slow" ? "The render took longer than 20 minutes and was stopped. Make the scene lighter or shorter." : reason(s.log ?? s.error ?? ""));
    if (Date.now() - (m.renderAt ?? 0) > (m.free ? FREE_GIVE_UP_MS : GIVE_UP_MS)) { await render(this.env, `${id}/kill`, { method: "POST" }).catch(() => {}); return this.end(id, now, "failed", m.free ? "The free video took longer than 5 minutes to render and was stopped. Make the scene lighter." : "The render took too long and was stopped."); }
    const p = [...(s.log ?? "").matchAll(/"done":(\d+),"total":(\d+)/g)].at(-1);
    return this.save(now, { misses: 0, ...(p ? { frames: [Number(p[1]), Number(p[2])] as [number, number] } : {}) });
  }

  async status(id: string, waitS: number) {
    const until = Date.now() + waitS * 1000;
    let m = await this.look(id);
    while (m?.state === "rendering" && Date.now() + 2000 < until) { await scheduler.wait(2000); m = await this.look(id); }
    return m ? { ...m, project: await this.list() } : null;
  }

  async cancel(id: string) {
    const m = await this.meta();
    if (!m) return { error: "No such video." };
    if (m.state !== "rendering") return { error: "Nothing is rendering for this video." };
    await this.end(id, m, "cancelled");
    await render(this.env, `${id}/kill`, { method: "POST" }).then((r) => r.body?.cancel()).catch((e) => console.error("kill failed", id, String(e)));
    return { ok: true as const };
  }

  async alarm() {
    const m = await this.meta();
    if (!m) return;
    const id = this.ctx.id.name;
    if (m.state === "rendering" && id) { const after = await this.look(id); if (after?.state === "rendering") await this.store.setAlarm(Date.now() + CHECK_MS); return; }
    if (Date.now() >= m.expiresAt) return this.store.deleteAll();
    await this.store.setAlarm(m.expiresAt);
  }
}

/** The useful line of a failed render, without paths of our server. */
export function reason(log: string) {
  const told = [...log.matchAll(/"error":"((?:[^"\\]|\\.)*)"/g)].at(-1)?.[1];   // the engine's own sentence, when it gave one
  if (told) { try { log = JSON.parse(`"${told}"`); } catch { log = told; } }
  const lines = log.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^@hf-diagnostic|^\W*Render failed\W*$/.test(l));
  const hit = lines.filter((l) => /error|fail|cannot|missing|not found|invalid/i.test(l)).slice(-3);
  return `The render failed. ${(told ? lines : hit.length ? hit : lines.slice(-2)).join(" | ").replace(/(?:[A-Za-z]:)?[\\/][^\s"'|]*[\\/](?=[^\\/\s"'|]+)/g, "").slice(0, 600)}`.trim();
}

type Free = { made: number; starts: number; madeBy: Record<string, number>; triedBy: Record<string, number>; doneBy: Record<string, number> };
type Count = { day: string; made: number; renders: number; free?: Free };
const noFree = (): Free => ({ made: 0, starts: 0, madeBy: {}, triedBy: {}, doneBy: {} });
/** What the stats page shows. Only numbers: no titles, no files, nobody's address. */
type Tally = { calls: Record<string, number>; opened: number; rendered: number; seconds: number };
export type Usage = { since: string | null; total: number; days: { day: string; n: number }[]; tools: Record<string, number>; videos: { opened: number; rendered: number; seconds: number } };
const noTally = (): Tally => ({ calls: {}, opened: 0, rendered: 0, seconds: 0 });
const sum = (t: Tally) => Object.values(t.calls).reduce((a, b) => a + b, 0);

/** Counts what runs now and what ran today, for everybody together. Free videos have their own, smaller counts. */
export class Desk extends DurableObject<Env> {
  private async tally(change: (t: Tally) => void) {
    const day = new Date().toISOString().slice(0, 10), s = this.ctx.storage;
    const [d, all, since] = await Promise.all([s.get<Tally>(`u:${day}`), s.get<Tally>("all"), s.get<string>("since")]);
    const a = d ?? noTally(), b = all ?? noTally();
    change(a); change(b);
    await s.put({ [`u:${day}`]: a, all: b, ...(since ? {} : { since: day }) });
  }
  /** One answer to an agent. */
  note(tool: string) { return this.tally((t) => { t.calls[tool] = (t.calls[tool] ?? 0) + 1; }); }
  async usage(): Promise<Usage> {
    const s = this.ctx.storage, all = (await s.get<Tally>("all")) ?? noTally(), since = (await s.get<string>("since")) ?? null;
    const saved = await s.list<Tally>({ prefix: "u:" }), days: Usage["days"] = [], tools: Record<string, number> = {};
    for (let i = 29; i >= 0; i--) {
      const day = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10), t = saved.get(`u:${day}`);
      if (since && day >= since) days.push({ day, n: t ? sum(t) : 0 });
      for (const [k, n] of Object.entries(t?.calls ?? {})) tools[k] = (tools[k] ?? 0) + n;
    }
    return { since, total: sum(all), days, tools, videos: { opened: all.opened, rendered: all.rendered, seconds: Math.round(all.seconds) } };
  }
  private async today(): Promise<Count> { const day = new Date().toISOString().slice(0, 10), c = await this.ctx.storage.get<Count>("count"); return c?.day === day ? c : { day, made: 0, renders: 0 }; }
  async open(free?: string) {
    const c = await this.today();
    if (!free) {
      if (c.made >= Number(this.env.MAX_NEW_A_DAY)) return { error: "Rendivium has taken its limit of new videos for today. Try again tomorrow (UTC)." };
      await this.ctx.storage.put("count", { ...c, made: c.made + 1 });
      await this.tally((t) => { t.opened++; });
      return { ok: true as const };
    }
    const f = c.free ?? noFree();
    if (f.doneBy[free]) return { error: "Your free video for today is already made. Come back tomorrow (UTC), or use an invite code." };
    if ((f.madeBy[free] ?? 0) >= FREE.newADay || f.made >= Number(this.env.MAX_FREE_NEW_A_DAY)) return { error: "No more free videos can be opened today. Try again tomorrow (UTC), or use an invite code." };
    await this.ctx.storage.put("count", { ...c, free: { ...f, made: f.made + 1, madeBy: { ...f.madeBy, [free]: (f.madeBy[free] ?? 0) + 1 } } });
    await this.tally((t) => { t.opened++; });
    return { ok: true as const };
  }
  async take(id: string, free?: string) {
    const running = Object.fromEntries(Object.entries((await this.ctx.storage.get<Record<string, number>>("running")) ?? {}).filter(([, t]) => Date.now() - t < GIVE_UP_MS + 60_000));
    const c = await this.today(), f = c.free ?? noFree();
    if (free) {
      if (f.doneBy[free]) return { error: "Your free video for today is already made. Come back tomorrow (UTC), or use an invite code." };
      if ((f.triedBy[free] ?? 0) >= FREE.triesADay) return { error: `A free video gets ${FREE.triesADay} render tries a day and yours are used. Try again tomorrow (UTC).` };
      if (f.starts >= Number(this.env.MAX_FREE_A_DAY)) return { error: "Today's free videos are all taken. Your files are kept for 24 hours; try again tomorrow (UTC)." };
    }
    if (c.renders >= Number(this.env.MAX_RENDERS_A_DAY)) return { error: "Rendivium has reached its render limit for today. Your files are kept for 24 hours; try again tomorrow (UTC)." };
    if (Object.keys(running).length >= Number(this.env.MAX_RUNNING)) return { error: "All render places are busy. Call render_video again in a minute; your files are kept." };
    const next = free ? { ...f, starts: f.starts + 1, triedBy: { ...f.triedBy, [free]: (f.triedBy[free] ?? 0) + 1 } } : c.free;
    await this.ctx.storage.put({ running: { ...running, [id]: Date.now() }, count: { ...c, renders: c.renders + 1, ...(next ? { free: next } : {}) } });
    return { ok: true as const };
  }
  /** Frees the render place. `done` is given when the video was finished; its `free` marks that this caller has had today's free video. */
  async give(id: string, done?: { seconds: number; free?: string }) {
    const r = (await this.ctx.storage.get<Record<string, number>>("running")) ?? {}; delete r[id]; await this.ctx.storage.put("running", r);
    if (!done) return;
    await this.tally((t) => { t.rendered++; t.seconds += done.seconds; });
    if (!done.free) return;
    const c = await this.today(), f = c.free ?? noFree();
    await this.ctx.storage.put("count", { ...c, free: { ...f, doneBy: { ...f.doneBy, [done.free]: 1 } } });
  }
}
