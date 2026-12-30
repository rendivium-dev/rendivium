import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
gsap.registerPlugin(ScrollTrigger);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const stage = document.querySelector(".toy"), canvas = stage?.querySelector("canvas");
document.querySelectorAll("nav a").forEach((a) => !a.hash && a.pathname === location.pathname && a.setAttribute("aria-current", "page"));
// each page looks at its own corner of the same world: [eye x y z, target x y z, lens], wide screens then phones
const VIEWS = { all: [[1.35, 3.9, 17.5, 1.35, 1.45, 0, 21], [-10, 6.2, 17, 1.7, 0.75, 0, 25]], agent: [[-3.6, 2.7, 11.5, -4.3, 1.45, 0.3, 24], [-2.6, 2.6, 9.5, -4.2, 1.2, 0.3, 27]], coin: [[5.4, 2.7, 11.5, 4.6, 1.45, 0.3, 24], [5.6, 2.6, 9.5, 4.9, 1.2, 0.3, 27]] };

// the hero: the toy world, drawn live. It follows the pointer a little and rests when it is off screen.
async function hero() {
  const { makeToy, daily } = await import("./toy.js");
  await Promise.all([document.fonts.load('400 100px "Gloock"'), document.fonts.load('600 50px "Instrument Sans Variable"')]);
  const px = () => Math.min(2, devicePixelRatio || 1), box = () => stage.getBoundingClientRect();
  let b = box(), toy = makeToy(canvas, { w: Math.round(b.width * px()), h: Math.round(b.height * px()), alpha: true, shadow: innerWidth < 700 ? 1024 : 2048 });
  let mx = 0, my = 0, sx = 0, sy = 0, seen = true, t0 = performance.now();
  addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  addEventListener("resize", () => { b = box(); toy.size(Math.round(b.width * px()), Math.round(b.height * px())); });
  new IntersectionObserver(([e]) => (seen = e.isIntersecting)).observe(stage);
  const frame = (now) => {
    requestAnimationFrame(frame); if (!seen) return; const t = still ? 2.9 : (now - t0) / 1000; sx += (mx - sx) * 0.05; sy += (my - sy) * 0.05;
    const wide = b.width / b.height > 1.7; toy.set(daily(t + 2));
    const v = VIEWS[stage.dataset.view || "all"][wide ? 0 : 1]; toy.view(v[0] + sx * 1.8, v[1] - sy * 0.8, v[2], v[3], v[4], v[5], v[6]);
    toy.draw();
  };
  requestAnimationFrame(frame);
}
if (stage) hero();
const track = document.querySelector(".track");
if (track) import("./statues.js").then((m) => m.statues(track, still));

if (!still) {
  const lenis = new Lenis({ anchors: true }); lenis.on("scroll", ScrollTrigger.update); gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
    if (stage) gsap.from(".hero > :not(.toy)", { y: 18, opacity: 0, duration: 0.9, stagger: 0.07, ease: "power3.out" });
  if (stage) gsap.from(".toy", { opacity: 0, duration: 1.1, delay: 0.35, ease: "power2.out" });
  gsap.utils.toArray("main > .wrap:not(.docs) > *, .after .wrap > *").forEach((e) => gsap.from(e, { y: 28, opacity: 0, duration: 1, ease: "power3.out", scrollTrigger: { trigger: e, start: "top 90%" } }));
}

// docs: copy buttons, and the part being read is marked in the list
document.querySelectorAll(".copy").forEach((b) => b.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(b.closest(".snip").querySelector("code").textContent); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
  setTimeout(() => (b.textContent = "Copy"), 1600);
}));
const toc = [...document.querySelectorAll(".toc a")], parts = toc.map((a) => document.querySelector(a.hash));
if (toc.length) {
  const mark = () => { let k = 0; parts.forEach((p, i) => { if (p.getBoundingClientRect().top < 180) k = i; }); if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) k = parts.length - 1; toc.forEach((a, i) => a.classList.toggle("on", i === k)); };
  addEventListener("scroll", mark, { passive: true }); mark();
}
// home: the top bar leaves once the statues are over, so it never lies on the text
if (track) { const f = () => document.body.classList.toggle("past", track.getBoundingClientRect().bottom < innerHeight * 0.92); addEventListener("scroll", f, { passive: true }); f(); }
