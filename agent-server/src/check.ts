// Rules for what an agent may send. Everything here is plain functions, so it can be tested without a server.
export const LIMITS = { totalBytes: 40_000_000, files: 300, pathLength: 180, minSeconds: 1, maxSeconds: 60, maxSide: 2560, maxPixels: 2560 * 1440, maxFps: 60 };

/** The free video: no invite code, no wallet. Small on purpose. */
export const FREE = { seconds: 10, pixels: 1920 * 1080, fps: 30, triesADay: 3, newADay: 5 };

export class Refused extends Error {}

/** What a free video may not be. Empty when it fits. */
export function freeProblems(f: Facts, speed: string): string[] {
  const p: string[] = [];
  if (f.seconds > FREE.seconds) p.push(`The free video is up to ${FREE.seconds} seconds; this one is ${f.seconds}. Shorten data-duration.`);
  if (f.width * f.height > FREE.pixels) p.push(`The free video is up to 1920 x 1080 (or 1080 x 1920); this one is ${f.width} x ${f.height}.`);
  if (f.fps > FREE.fps) p.push(`The free video is up to ${FREE.fps} fps; this one is ${f.fps}.`);
  if (speed !== "standard") p.push("The free video renders at standard speed. Leave speed out.");
  return p;
}

/** A safe path inside the project, or null for files that computers add by themselves and that we leave out. */
export function cleanPath(raw: string): string | null {
  const p = raw.replace(/^(\.\/)+/, "");
  if (!p || p.length > LIMITS.pathLength) throw new Refused(`File name is empty or longer than ${LIMITS.pathLength} characters.`);
  if (/[\\\x00-\x1f\x7f:*?"<>|]/.test(p) || p.startsWith("/")) throw new Refused(`File name not allowed: ${JSON.stringify(p.slice(0, 80))}. Use plain relative names such as assets/logo.png.`);
  const parts = p.split("/");
  if (parts.some((s) => s === "" || s === "." || s === "..")) throw new Refused(`File name not allowed: ${JSON.stringify(p.slice(0, 80))}. It must stay inside the project.`);
  if (parts.some((s) => s.startsWith("._") || s === ".DS_Store" || s === "node_modules" || s === ".git" || s === ".hyperframes")) return null;
  return p;
}

/** Reads a stream in exact pieces. */
class Reader {
  private parts: Uint8Array[] = [];
  private have = 0;
  private src: ReadableStreamDefaultReader<Uint8Array>;
  constructor(stream: ReadableStream<Uint8Array>) {
    this.src = stream.getReader();
  }
  /** Up to n bytes; fewer only at the end of the stream. */
  async take(n: number): Promise<Uint8Array> {
    while (this.have < n) {
      const { done, value } = await this.src.read();
      if (done) break;
      if (value.length) this.parts.push(value), (this.have += value.length);
    }
    const out = new Uint8Array(Math.min(n, this.have));
    let at = 0;
    while (at < out.length) {
      const first = this.parts[0];
      const use = Math.min(first.length, out.length - at);
      out.set(first.subarray(0, use), at);
      at += use;
      if (use === first.length) this.parts.shift();
      else this.parts[0] = first.subarray(use);
    }
    this.have -= out.length;
    return out;
  }
  cancel() {
    return this.src.cancel().catch(() => {});
  }
}

const text = (b: Uint8Array) => {
  const end = b.indexOf(0);
  return new TextDecoder().decode(end < 0 ? b : b.subarray(0, end));
};

/** Reads a tar.gz and hands over plain files only. Links, devices and names that leave the project are refused. */
export async function readPack(gz: ReadableStream<Uint8Array>, chunk: number, onChunk: (path: string, index: number, data: Uint8Array) => Promise<void>, onFile: (path: string, size: number) => Promise<void>) {
  const r = new Reader(gz.pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
  let total = 0, entries = 0, longName = "";
  const seen = new Set<string>();
  try {
    for (;;) {
      const h = await r.take(512);
      if (h.length === 0 || h.every((b) => b === 0)) break;
      if (h.length < 512) throw new Refused("The tar.gz is cut off.");
      let sum = 0;
      for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
      if (parseInt(text(h.subarray(148, 156)).trim(), 8) !== sum) throw new Refused("This is not a tar.gz file.");
      const sizeText = text(h.subarray(124, 136)).trim();
      if (!/^[0-7]+$/.test(sizeText)) throw new Refused("A file in the tar.gz has a broken size.");
      const size = parseInt(sizeText, 8), type = h[156] ? String.fromCharCode(h[156]) : "0";
      if (++entries > LIMITS.files * 4) throw new Refused(`Too many files. The limit is ${LIMITS.files}.`);
      total += size;
      if (total > LIMITS.totalBytes) throw new Refused(`The project is larger than ${LIMITS.totalBytes / 1e6} MB unpacked.`);
      const skipPad = () => r.take((512 - (size % 512)) % 512);
      if (type === "L" || type === "x" || type === "g") {   // long names, written as an extra entry before the file
        if (size > 65_536) throw new Refused("A file name in the tar.gz is too long.");
        const body = await r.take(size);
        await skipPad();
        if (type === "L") longName = text(body);
        if (type === "x") {
          const rec = new TextDecoder().decode(body);
          if (/^\d+ size=/m.test(rec)) throw new Refused("A file in the tar.gz has a size note this server does not read.");
          longName = rec.match(/^\d+ path=(.*)$/m)?.[1] ?? "";
        }
        continue;
      }
      const prefix = text(h.subarray(257, 262)) === "ustar" ? text(h.subarray(345, 500)) : "";
      const short = text(h.subarray(0, 100)), raw = longName || (prefix && h[263] === 48 ? `${prefix}/${short}` : short);
      longName = "";
      if (type === "5") continue;
      if (type !== "0" && type !== "7") throw new Refused(`${JSON.stringify(raw.slice(0, 80))} is a link or a special file. Send plain files only.`);
      const path = cleanPath(raw);
      if (path && seen.has(path)) throw new Refused(`${path} is in the tar.gz twice.`);
      if (path) seen.add(path);
      if (seen.size > LIMITS.files) throw new Refused(`Too many files. The limit is ${LIMITS.files}.`);
      for (let left = size, i = 0; left > 0; i++) {
        const data = await r.take(Math.min(chunk, left));
        if (data.length < Math.min(chunk, left)) throw new Refused("The tar.gz is cut off.");
        if (path) await onChunk(path, i, data);
        left -= data.length;
      }
      if (path) await onFile(path, size);
      await skipPad();
    }
  } catch (e) {
    await r.cancel();
    if (e instanceof Refused) throw e;
    if (e instanceof TypeError || /gzip|decompress|deflate|zlib/i.test(String(e))) throw new Refused("This is not a readable tar.gz file.");
    throw e;
  }
  if (!seen.size) throw new Refused("The tar.gz holds no files.");
}

/** One plain tar header. The pack for the render server is always written by us, never passed on from the agent. */
export function tarHeader(path: string, size: number, type = "0"): Uint8Array {
  const h = new Uint8Array(512), enc = new TextEncoder(), put = (s: string, at: number, max: number) => h.set(enc.encode(s).subarray(0, max), at);
  put(path, 0, 100); put("0000644\0", 100, 8); put("0000000\0", 108, 8); put("0000000\0", 116, 8);
  put(size.toString(8).padStart(11, "0") + "\0", 124, 12); put("00000000000\0", 136, 12); put("        ", 148, 8); put(type, 156, 1); put("ustar\x0000", 257, 8);
  put(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}

/** Header bytes for a file, with a long name entry in front when the name needs it. */
export function tarEntry(path: string, size: number): Uint8Array[] {
  const name = new TextEncoder().encode(path);
  if (name.length <= 100) return [tarHeader(path, size)];
  const body = new Uint8Array(Math.ceil((name.length + 1) / 512) * 512);
  body.set(name);
  return [tarHeader("././@LongLink", name.length + 1, "L"), body, tarHeader(path, size)];
}

export type Facts = { seconds: number; width: number; height: number; fps: number };

/** Checks the page before a render is paid for. Returns the facts, or every problem found in words an agent can act on. */
export function checkProject(files: Map<string, string | null>): { facts: Facts } | { problems: string[] } {
  const html = files.get("index.html");
  if (html === undefined) return { problems: ["index.html is missing. It must sit at the top of the project, not inside a folder."] };
  const problems: string[] = [];
  const root = (html ?? "").replace(/<!--[\s\S]*?-->/g, "").match(/<[a-z][^>]*\sdata-composition-id\s*=[^>]*>/i)?.[0];
  if (!root) return { problems: ['index.html has no root element. Add <div data-composition-id="main" data-start="0" data-duration="10" data-width="1920" data-height="1080" data-fps="30">.'] };
  const num = (name: string) => { const m = root.match(new RegExp(`\\s${name}\\s*=\\s*["']?([^"'\\s>]+)`, "i")); return m ? Number(m[1]) : NaN; };
  const facts = { seconds: num("data-duration"), width: num("data-width"), height: num("data-height"), fps: /\sdata-fps\s*=/i.test(root) ? num("data-fps") : 30 };
  if (!(facts.seconds >= LIMITS.minSeconds && facts.seconds <= LIMITS.maxSeconds)) problems.push(`data-duration on the root must be ${LIMITS.minSeconds} to ${LIMITS.maxSeconds} seconds.`);
  const side = (n: number) => Number.isInteger(n) && n % 2 === 0 && n >= 240 && n <= LIMITS.maxSide;
  if (!side(facts.width) || !side(facts.height) || facts.width * facts.height > LIMITS.maxPixels) problems.push("data-width and data-height on the root must be even numbers, at most 2560 x 1440 (or 1440 x 2560).");
  if (!(Number.isInteger(facts.fps) && facts.fps >= 12 && facts.fps <= LIMITS.maxFps)) problems.push(`data-fps on the root must be a whole number from 12 to ${LIMITS.maxFps}.`);
  const outside = new Set<string>(), missing = new Set<string>();
  for (const [path, body] of files) {
    if (body === null) continue;
    const refs: string[] = [], src = body.replace(/<!--[\s\S]*?-->/g, "");
    if (/\.html?$/i.test(path)) for (const m of src.matchAll(/<(?!a[\s>])[a-z][a-z0-9-]*\s[^>]*?>/gi)) for (const a of m[0].matchAll(/\s(?:src|href|poster|data-composition-src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) refs.push(a[1] ?? a[2]);
    if (/\.(html?|css)$/i.test(path)) for (const m of src.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)|@import\s+["']([^"']+)["']/gi)) refs.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
    if (/\.(html?|m?js)$/i.test(path)) for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\bfetch\s*\(\s*)["'`]((?:https?:)?\/\/[^"'`]+)["'`]/g)) refs.push(m[1]);
    for (const ref of refs) {
      const r = ref.trim();
      if (!r || /^(data:|blob:|#|about:|javascript:|\$\{)/i.test(r) || r.includes("${")) continue;
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(r)) { outside.add(r.slice(0, 120)); continue; }
      let to: string;
      try { to = new URL(decodeURI(r.split(/[?#]/)[0]), `http://p/${path}`).pathname.slice(1); to = decodeURI(to); } catch { continue; }
      if (to && !files.has(to)) missing.add(to.slice(0, 120));
    }
  }
  if (outside.size) problems.push(`The render server has no internet. Put these files inside the project instead: ${[...outside].slice(0, 8).join(", ")}`);
  if (missing.size) problems.push(`These files are used but were not sent: ${[...missing].slice(0, 12).join(", ")}`);
  return problems.length ? { problems } : { facts };
}
