// node --test test/rules.test.ts   (no server needed)
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import test from "node:test";
import { checkProject, cleanPath, freeProblems, readPack, tarEntry, tarHeader } from "../src/check.ts";

const ROOT = '<div data-composition-id="main" data-start="0" data-duration="4" data-width="1920" data-height="1080" data-fps="30">';
const enc = new TextEncoder();
const pad = (n: number) => new Uint8Array((512 - (n % 512)) % 512);
const pack = (...e: [string, string, string?][]) => gzipSync(Buffer.concat([...e.flatMap(([p, b, t]) => (t ? [tarHeader(p, enc.encode(b).length, t)] : tarEntry(p, enc.encode(b).length)).concat(enc.encode(b), pad(enc.encode(b).length))), new Uint8Array(1024)]));
async function read(gz: Uint8Array) {
  const got: Record<string, string> = {}, parts: Record<string, Uint8Array[]> = {};
  await readPack(new Blob([gz as Uint8Array<ArrayBuffer>]).stream(), 1000, async (p, _i, d) => { (parts[p] ??= []).push(d); }, async (p, n) => { const b = Buffer.concat(parts[p] ?? []); assert.equal(b.length, n); got[p] = b.toString(); });
  return got;
}
const page = (body: string, root = ROOT) => new Map<string, string | null>([["index.html", `${root}${body}</div>`]]);
const problems = (f: Map<string, string | null>) => { const r = checkProject(f); return "problems" in r ? r.problems.join(" ") : ""; };

test("a normal pack comes through whole, long names too", async () => {
  const long = `assets/${"a".repeat(120)}.txt`, got = await read(pack(["index.html", "x".repeat(5000)], [long, "hi"], ["empty.css", ""]));
  assert.deepEqual(got, { "index.html": "x".repeat(5000), [long]: "hi", "empty.css": "" });
});
test("names that leave the project are refused", async () => {
  for (const p of ["../a", "a/../../b", "/etc/passwd", "C:/x", "a\\b", "a//b"]) assert.throws(() => cleanPath(p), /not allowed/, p);
  await assert.rejects(read(pack(["../../job.sh", "x"])), /inside the project/);
  assert.equal(cleanPath("./a/b.png"), "a/b.png");
  assert.equal(cleanPath("a/._b.png"), null);
});
test("links, devices, copies, junk and cut off packs are refused", async () => {
  for (const t of ["1", "2", "3", "6"]) await assert.rejects(read(pack(["x", "", t])), /link or a special file/);
  await assert.rejects(read(pack(["a", "1"], ["a", "2"])), /twice/);
  await assert.rejects(read(Buffer.from("hello, not a pack")), /not a readable/);
  await assert.rejects(read(gzipSync(Buffer.alloc(4096, 65))), /not a tar/);
  const good = pack(["index.html", "x".repeat(9000)]);
  await assert.rejects(read(good.subarray(0, 60)), /cut off|not a readable/);
  await assert.rejects(read(gzipSync(new Uint8Array(1024))), /no files/);
});
test("a small pack that unpacks to something huge is stopped", async () => {
  const big = gzipSync(Buffer.concat([tarHeader("zeros.bin", 200_000_000), Buffer.alloc(3_000_000)]));
  await assert.rejects(read(big), /larger than 40 MB/);
  await assert.rejects(read(pack(...Array.from({ length: 301 }, (_, i) => [`f${i}`, "x"] as [string, string]))), /Too many files/);
});
test("the page is checked before anything is rendered", () => {
  assert.deepEqual(checkProject(page("<h1>hi</h1>")), { facts: { seconds: 4, width: 1920, height: 1080, fps: 30 } });
  assert.match(problems(new Map([["video/index.html", ""]])), /top of the project/);
  assert.match(problems(new Map([["index.html", "<p>hi</p>"]])), /no root element/);
  for (const bad of ["0", "61", "abc", "-4", "1e9"]) assert.match(problems(page("", ROOT.replace('duration="4"', `duration="${bad}"`))), /1 to 60 seconds/);
  for (const bad of ["1921", "8000", "0"]) assert.match(problems(page("", ROOT.replace('width="1920"', `width="${bad}"`))), /even numbers/);
  assert.match(problems(page("", ROOT.replace('fps="30"', 'fps="240"'))), /data-fps/);
});
test("files from the internet and forgotten files are named", () => {
  assert.match(problems(page('<script src="https://cdn.x/gsap.js"></script>')), /no internet.*cdn\.x/);
  assert.match(problems(page("<style>@import 'https://fonts.x/a.css'; a{background:url(//y.z/b.png)}</style>")), /fonts\.x.*y\.z/);
  assert.match(problems(page('<script type="module">import a from "https://esm.x/three"</script>')), /esm\.x/);
  assert.match(problems(page('<img src="assets/a.png">')), /not sent: assets\/a\.png/);
});
test("ordinary pages are not refused by mistake", () => {
  const f = page('<!-- <img src="old.png"> --><a href="https://x.com">x</a><svg xmlns="http://www.w3.org/2000/svg"><use href="#a"/></svg><img src="./assets/my%20logo.png?v=2"><img src="data:image/png;base64,AA"><script>el.src = `assets/${n}.png`</script><p>See https://rendivium.example</p><link rel="stylesheet" href="css/a.css">');
  f.set("assets/my logo.png", null); f.set("css/a.css", "a{background:url('../assets/my logo.png')}");
  assert.equal(problems(f), "");
});

test("the free video is small: 10 s, 1080p, 30 fps, standard speed", () => {
  const ok = { seconds: 10, width: 1920, height: 1080, fps: 30 };
  assert.deepEqual(freeProblems(ok, "standard"), []);
  assert.deepEqual(freeProblems({ ...ok, width: 1080, height: 1920 }, "standard"), []);
  assert.match(freeProblems({ ...ok, seconds: 10.5 }, "standard").join(" "), /up to 10 seconds/);
  assert.match(freeProblems({ ...ok, width: 2560, height: 1440 }, "standard").join(" "), /1920 x 1080/);
  assert.match(freeProblems({ ...ok, fps: 60 }, "standard").join(" "), /30 fps/);
  assert.match(freeProblems(ok, "fast").join(" "), /standard speed/);
  assert.equal(freeProblems({ seconds: 60, width: 2560, height: 1440, fps: 60 }, "fast").length, 4);
});
