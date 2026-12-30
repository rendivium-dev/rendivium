// The Rendivium toy world: a small Athens in marble, gold and green. One agent with a laurel crown, the render temple,
// a calendar, a gold coin and the day's videos, on marble steps in front of a row of columns.
// The website and the launch film both draw this same world.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export const C = { paper: "#f6f5f0", card: "#fffefb", ink: "#16201a", deep: "#111b14", green: "#3ddb35", sand: "#e4e0d1", mint: "#c9f2c4", stone: "#cfd3c8", gold: "#d9b25f", marble: "#f3f0e9" };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const out = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const back = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
export const bounce = (x) => { x = clamp(x); const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; };
const lerp = (a, b, t) => a + (b - a) * t;

const LEAVES = ["M2.88 76.85C-2.86 67.41 -0.64 52.24 15.23 43.01C19.85 55.87 14.96 70.93 2.88 76.85Z", "M22.82 76.85C16.49 64.43 20.00 43.82 39.48 30.47C44.28 47.57 37.59 68.18 22.82 76.85Z", "M45.63 76.85C38.84 61.09 43.88 34.29 67.19 16.12C72.00 38.00 63.24 64.96 45.63 76.85Z", "M71.65 76.85C64.04 57.24 70.72 23.44 98.77 0.00C103.87 27.35 92.79 61.44 71.65 76.85Z"];
export const CODE = [["// day 12", 0], ['title("Day 12")', 1], ["logo.drop(0.5)", 1], ["agent.type(4.8)", 1], ["card.print(11.3)", 1], ["calendar.flip(15.2)", 1], ['music("launch.mp3")', 1]];

export function makeToy(canvas, { w, h, alpha = false, serif = "Gloock", sans = "Instrument Sans Variable", shadow = 2048, dof = false } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(w, h, false); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.02; R.outputColorSpace = THREE.SRGBColorSpace;
  if (alpha) R.setClearColor(0x000000, 0); else R.setClearColor(C.paper, 1);
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.72;
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 200);
  const sun = new THREE.DirectionalLight("#fff6e6", 2.5); sun.position.set(5, 11, 8); sun.castShadow = true; sun.shadow.mapSize.set(shadow, shadow); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 40 }); scene.add(sun, sun.target, new THREE.HemisphereLight("#ffffff", "#dfe6d8", 0.55));
  const rim = new THREE.DirectionalLight("#d8ffd2", 0.7); rim.position.set(-7, 4, -6); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ color: "#1c2a20", opacity: 0.2 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.48; floor.receiveShadow = true; scene.add(floor);

  const M = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.52, clearcoat: 0.35, clearcoatRoughness: 0.5, ...o });
  // marble: soft grey-green veins on warm white, drawn once and always the same
  const rnd = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  const veins = (() => { const c = document.createElement("canvas"); c.width = c.height = 1024; const g = c.getContext("2d"); g.fillStyle = C.marble; g.fillRect(0, 0, 1024, 1024);
    for (let pass = 0; pass < 2; pass++) { g.filter = `blur(${pass ? 1.2 : 9}px)`; for (let i = 0; i < (pass ? 26 : 16); i++) { let x = rnd() * 1024, y = rnd() * 1024, a = rnd() * 6.3; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 90; y += Math.sin(a) * 90; g.lineTo(x, y); } g.strokeStyle = pass ? `rgba(96,110,100,${0.16 + rnd() * 0.22})` : `rgba(140,150,136,${0.12 + rnd() * 0.14})`; g.lineWidth = pass ? 1 + rnd() * 2.4 : 14 + rnd() * 26; g.stroke(); } }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
  const marbleMat = (rx = 1, ry = 1) => { const m = veins.clone(); m.repeat.set(rx, ry); m.needsUpdate = true; return M("#ebe5d8", { map: m, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25 }); };
  const mats = { card: M(C.card, { roughness: 0.3, clearcoat: 0.8 }), ink: M(C.ink, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 }), deep: M(C.deep, { roughness: 0.3 }), green: M(C.green, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 }), sand: M(C.sand), mint: M(C.mint), stone: M(C.stone), marble: marbleMat(0.5, 0.5), slab: marbleMat(3, 1),
    gold: M(C.gold, { metalness: 1, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.2 }), glow: M(C.green, { emissive: C.green, emissiveIntensity: 0.9, roughness: 0.3 }) };
  const shade = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const box = (x, y, z, r, m) => shade(new THREE.Mesh(new RoundedBoxGeometry(x, y, z, 5, Math.min(r, x / 2, y / 2, z / 2)), m));
  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  // a short, chunky Doric column with flutes
  const shaft = (r, h) => { const g = new THREE.CylinderGeometry(r * 0.86, r, h, 80, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); if (Math.abs(Math.abs(y) - h / 2) > 1e-4 || Math.hypot(x, z) > 1e-4) { const k = 1 - 0.07 * Math.pow(Math.abs(Math.sin(Math.atan2(z, x) * 8)), 0.6); p.setX(i, x * k); p.setZ(i, z * k); } } g.computeVertexNormals(); return g; };
  function column(r, h, m = mats.marble) { const g = new THREE.Group(); g.add(at(shade(new THREE.Mesh(shaft(r, h), m)), 0, h / 2 + r * 0.3, 0), at(shade(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.25, r * 0.3, 40), m)), 0, r * 0.15, 0), at(shade(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.22, r * 0.9, r * 0.34, 40), m)), 0, h + r * 0.47, 0), at(box(r * 2.7, r * 0.34, r * 2.7, 0.03, m), 0, h + r * 0.81, 0)); g.userData.top = h + r * 0.98; return g; }
  const tex = (tw, th, paint) => { const c = document.createElement("canvas"); c.width = tw; c.height = th; const g = c.getContext("2d"); paint(g, tw, th); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const screen = (x, y, map, lit = false) => new THREE.Mesh(new THREE.PlaneGeometry(x, y), lit ? new THREE.MeshStandardMaterial({ map, roughness: 0.85 }) : new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  const rr = (g, x, y, a, b, r) => { g.beginPath(); g.roundRect(x, y, a, b, r); g.fill(); };

  // the four laurel leaves of the logo, raised
  const leafShapes = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${LEAVES.map((d) => `<path d="${d}"/>`).join("")}</svg>`).paths.map((p) => SVGLoader.createShapes(p));
  function mark(size, depth, colors) {
    const g = new THREE.Group(), s = size / 100;
    leafShapes.forEach((sh, i) => { const geo = new THREE.ExtrudeGeometry(sh, { depth: depth / s, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 3, curveSegments: 18 }); geo.translate(-50, -38.4, 0); const m = colors[i].clone(); m.side = THREE.DoubleSide; g.add(shade(new THREE.Mesh(geo, m))); });
    g.scale.set(s, -s, s); return g;
  }

  // coin: gold, green enamel in the middle, the four leaves raised in gold
  const coin = new THREE.Group(); {
    const s = new THREE.Shape(); s.absarc(0, 0, 0.94, 0, Math.PI * 2);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 8, curveSegments: 72 }); geo.translate(0, 0, -0.06);
    coin.add(shade(new THREE.Mesh(geo, mats.gold)));
    for (const z of [1, -1]) { const side = new THREE.Group(), disc = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.02, 72), mats.green)); disc.rotation.x = Math.PI / 2; disc.position.z = 0.122;
      const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(0.77, 0.034, 12, 72), mats.gold)); ring.position.z = 0.13; const m = mark(0.9, 0.045, [mats.gold, mats.gold, mats.gold, mats.gold]); m.position.set(0, 0.02, 0.13);
      for (let i = 0; i < 40; i++) { const d = shade(new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), mats.gold)), a = (i / 40) * Math.PI * 2; d.position.set(Math.cos(a) * 0.885, Math.sin(a) * 0.885, 0.125); side.add(d); }
      side.add(disc, ring, m); side.rotation.y = z > 0 ? 0 : Math.PI; coin.add(side); }
  }

  // calendar: a chunky block with tear-off pages
  const dayMaps = new Map();
  const dayMap = (n) => { if (!dayMaps.has(n)) dayMaps.set(n, tex(560, 470, (g, a, b) => { g.fillStyle = C.card; g.fillRect(0, 0, a, b); g.fillStyle = "#5a645c"; g.textAlign = "center"; g.font = `600 58px "${sans}"`; g.letterSpacing = "14px"; g.fillText("DAY", a / 2 + 7, 96); g.letterSpacing = "0px"; g.fillStyle = C.ink; g.font = `400 ${n > 99 ? 250 : 300}px "${serif}"`; g.fillText(String(n), a / 2, 372); })); return dayMaps.get(n); };
  const cal = new THREE.Group(); let under, top, hinge; {
    cal.add(at(box(1.62, 1.86, 0.6, 0.12, mats.marble), 0, 0.93, 0), at(box(1.64, 0.46, 0.62, 0.12, mats.green), 0, 1.64, 0), at(box(1.66, 0.045, 0.64, 0.02, mats.gold), 0, 1.4, 0));
    for (const x of [-0.42, 0.42]) { const r = shade(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 10, 28), mats.gold)); r.rotation.y = Math.PI / 2; cal.add(at(r, x, 1.88, 0.02)); }
    under = screen(1.3, 1.09, dayMap(1), true); under.receiveShadow = true; cal.add(at(under, 0, 0.78, 0.303));
    hinge = new THREE.Group(); hinge.position.set(0, 1.325, 0.306); top = screen(1.3, 1.09, dayMap(1), true); top.material.transparent = true; top.material.side = THREE.DoubleSide; top.position.y = -0.545; hinge.add(top); cal.add(hinge);
  }
  function setDay(f) { const n = Math.max(1, Math.floor(f)), p = f - Math.floor(f); under.material.map = dayMap(p > 0.001 ? n + 1 : n); top.material.map = dayMap(n); const q = ease(p); hinge.rotation.x = -q * 2.2; hinge.position.y = 1.325 + q * q * 1.1; hinge.position.z = 0.306 + q * 0.5; top.material.opacity = 1 - Math.pow(p, 3); hinge.visible = p > 0.001 && p < 0.995; }

  // a finished video: a small slab with a screen
  const vidMaps = new Map();
  const vidMap = (n) => { if (!vidMaps.has(n)) vidMaps.set(n, tex(720, 420, (g, a, b) => { const gr = g.createLinearGradient(0, 0, a, b); gr.addColorStop(0, "#1c2b21"); gr.addColorStop(1, C.deep); g.fillStyle = gr; g.fillRect(0, 0, a, b); g.fillStyle = C.green; g.beginPath(); g.arc(a / 2, b / 2 - 24, 82, 0, 7); g.fill(); g.fillStyle = C.deep; g.beginPath(); g.moveTo(a / 2 - 24, b / 2 - 66); g.lineTo(a / 2 + 46, b / 2 - 24); g.lineTo(a / 2 - 24, b / 2 + 18); g.fill(); g.fillStyle = C.card; g.font = `400 64px "${serif}"`; g.textAlign = "left"; g.fillText("Day " + n, 40, b - 62); g.fillStyle = "#ffffff38"; rr(g, 40, b - 40, a - 80, 10, 5); g.fillStyle = C.green; rr(g, 40, b - 40, (a - 80) * 0.36, 10, 5); })); return vidMaps.get(n); };
  function video() { const g = new THREE.Group(); g.add(box(1.7, 1.06, 0.1, 0.1, mats.card), at(box(1.76, 1.12, 0.05, 0.1, mats.gold), 0, 0, -0.03)); const s = screen(1.52, 0.887, vidMap(1)); s.position.z = 0.052; g.add(s); g.userData.s = s; return g; }
  const label = (v, n) => { v.userData.s.material.map = vidMap(Math.max(1, n)); };

  // laptop with the code on it
  const laptop = new THREE.Group(); let codeTex, codeCtx, codeShown = -1; {
    laptop.add(at(box(2.0, 0.1, 1.3, 0.05, mats.marble), 0, 0.05, 0));
    const keys = screen(1.74, 0.62, tex(696, 248, (g, a, b) => { g.fillStyle = C.stone; g.fillRect(0, 0, a, b); g.fillStyle = "#f4f5ef"; for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) rr(g, 8 + c * 57 + (r % 2) * 10, 8 + r * 60, 46, 46, 10); }), true); keys.rotation.x = -Math.PI / 2; laptop.add(at(keys, 0, 0.102, 0.2));
    const lid = new THREE.Group(); lid.position.set(0, 0.08, -0.62); lid.rotation.x = -0.26; lid.add(at(box(2.0, 1.3, 0.08, 0.06, mats.marble), 0, 0.65, 0));
    codeTex = tex(900, 560, () => {}); codeCtx = codeTex.image.getContext("2d"); lid.add(at(screen(1.84, 1.145, codeTex), 0, 0.65, 0.042)); laptop.add(lid);
  }
  const total = CODE.reduce((n, l) => n + l[0].length, 0);
  function setTyped(p) {
    const n = Math.round(clamp(p) * total); if (n === codeShown) return; codeShown = n; const g = codeCtx; g.fillStyle = C.deep; g.fillRect(0, 0, 900, 560);
    g.fillStyle = "#ffffff2e"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(40 + i * 30, 38, 8, 0, 7); g.fill(); }
    g.font = `600 44px "${sans}"`; g.textAlign = "left"; let left = n, y = 122, cx = 40, cy = y;
    for (const [line, kind] of CODE) { if (left <= 0) break; const s = line.slice(0, left); left -= line.length; if (!kind) { g.fillStyle = "#8fa094"; g.fillText(s, 40, y); cx = 40 + g.measureText(s).width; } else { const i = Math.min(s.length, Math.max(line.indexOf("("), 0)), a = s.slice(0, i), b = s.slice(i); g.fillStyle = C.green; g.fillText(a, 40, y); const wa = g.measureText(a).width; g.fillStyle = C.card; g.fillText(b, 40 + wa, y); cx = 40 + wa + g.measureText(b).width; } cy = y; y += 64; }
    if (n < total) { g.fillStyle = C.green; g.fillRect(cx + 6, cy - 36, 16, 44); } codeTex.needsUpdate = true;
  }

  // the one agent
  const bot = new THREE.Group(); let eyes = [], arms = [], head; {
    head = new THREE.Group(); head.add(at(box(1.0, 0.86, 0.86, 0.26, mats.marble), 0, 0, 0), at(box(0.7, 0.42, 0.08, 0.13, mats.deep), 0, 0.04, 0.41));
    for (const x of [-0.16, 0.16]) { const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.09, 6, 14), mats.glow); head.add(at(e, x, 0.06, 0.455)); eyes.push(e); }
    for (const x of [-0.52, 0.52]) { const ear = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 24), mats.gold)); ear.rotation.z = Math.PI / 2; head.add(at(ear, x, 0.02, 0)); }
    const crown = new THREE.Group(); for (let i = 0; i < 18; i++) { if (i === 4 || i === 5) continue; const a = (i / 18) * Math.PI * 2 + 0.87, l = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mats.gold)); l.scale.set(0.05, 0.022, 0.13); l.position.set(Math.sin(a) * 0.5, (i % 2) * 0.035, Math.cos(a) * 0.44); l.rotation.set(0.5, a + (i % 2 ? 0.75 : -0.75) + Math.PI / 2, 0, "YXZ"); crown.add(l); } crown.position.y = 0.4; crown.rotation.x = -0.16; head.add(crown);
    head.position.y = 0.86; bot.add(head);
    for (const x of [-0.25, 0.25]) bot.add(at(shade(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 14), mats.ink)), x, 0.3, 0), at(box(0.3, 0.17, 0.42, 0.08, mats.ink), x, 0.085, 0.07));
    for (const x of [-0.6, 0.6]) { const p = new THREE.Group(); p.position.set(x, 0.74, 0.08); p.add(at(shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 6, 14), mats.green)), 0, -0.2, 0)); bot.add(p); arms.push(p); }
  }

  // the render temple: code goes in at the front, the video rises out of the roof
  const machine = new THREE.Group(); let lamp, shell, dispTex, dispCtx, dispShown = -2; {
    shell = new THREE.Group(); shell.add(at(box(2.36, 1.36, 1.36, 0.1, mats.ink), 0, 0.84, 0), at(box(1.3, 0.13, 0.12, 0.05, M("#060b08")), -0.36, 0.42, 0.64));
    const m = mark(0.56, 0.05, [mats.gold, mats.gold, mats.gold, mats.gold]); m.position.set(-0.5, 1.02, 0.684); shell.add(m);
    dispTex = tex(360, 200, () => {}); dispCtx = dispTex.image.getContext("2d"); shell.add(at(box(0.84, 0.5, 0.05, 0.05, mats.gold), 0.62, 1.05, 0.67), at(screen(0.76, 0.42, dispTex), 0.62, 1.05, 0.698));
    lamp = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 24), M(C.green, { emissive: C.green, emissiveIntensity: 0.2 }))); lamp.rotation.x = Math.PI / 2; shell.add(at(lamp, 0.62, 0.62, 0.69));
    machine.add(at(box(3.3, 0.16, 2.3, 0.05, mats.marble), 0, 0.08, 0), shell);
    for (const x of [-1.38, 1.38]) for (const z of [-0.82, 0.82]) machine.add(at(column(0.15, 1.22), x, 0.16, z));
    machine.add(at(box(3.3, 0.2, 2.3, 0.05, mats.marble), 0, 1.68, 0), at(box(3.36, 0.05, 2.36, 0.02, mats.gold), 0, 1.57, 0), at(box(1.95, 0.05, 0.2, 0.02, M("#060b08")), 0, 1.765, 0.08));
  }
  function setProg(p) { const n = p <= 0 ? -1 : Math.round(clamp(p) * 600); if (n === dispShown) return; dispShown = n; const g = dispCtx; g.fillStyle = C.deep; g.fillRect(0, 0, 360, 200); g.textAlign = "left"; g.fillStyle = "#8fa094"; g.font = `600 30px "${sans}"`; g.fillText(n < 0 ? "READY" : n >= 600 ? "DONE" : "FRAME", 30, 58); g.fillStyle = C.card; g.font = `400 66px "${serif}"`; g.fillText(n < 0 ? "600" : String(n), 28, 128); g.fillStyle = "#ffffff30"; rr(g, 30, 152, 300, 12, 6); g.fillStyle = C.green; if (n > 0) rr(g, 30, 152, Math.max(12, 300 * n / 600), 12, 6); dispTex.needsUpdate = true; }
  // the page of code that travels from the laptop into the machine
  const sheet = new THREE.Group(); { sheet.add(box(1.1, 0.05, 0.74, 0.025, mats.card)); const s = screen(1.0, 0.64, tex(400, 256, (g, a, b) => { g.fillStyle = C.card; g.fillRect(0, 0, a, b); [[150, 1], [250, 0], [200, 0], [280, 1], [170, 0]].forEach(([l, k], i) => { g.fillStyle = k ? C.green : "#c5cabf"; rr(g, 34, 30 + i * 42, l, 18, 9); }); }), true); s.rotation.x = -Math.PI / 2; s.position.y = 0.027; sheet.add(s); }

  // the marble steps, a meander in gold along the front, and the colonnade behind
  const CX = 1.35, stage = new THREE.Group(); {
    [[17.2, 5.6, -0.16], [16.5, 5.0, 0], [15.8, 4.4, 0.16]].forEach(([a, b, y]) => stage.add(at(box(a, 0.16, b, 0.04, mats.slab), CX, y - 0.24, 0.3)));
    const key = tex(64, 64, (g) => { g.fillStyle = "#f1eee6"; g.fillRect(0, 0, 64, 64); g.strokeStyle = C.gold; g.lineWidth = 6; g.lineCap = "square"; g.beginPath(); g.moveTo(0, 55); g.lineTo(9, 55); g.lineTo(9, 9); g.lineTo(55, 9); g.lineTo(55, 41); g.lineTo(25, 41); g.lineTo(25, 25); g.lineTo(41, 25); g.moveTo(55, 55); g.lineTo(64, 55); g.moveTo(55, 41); g.lineTo(55, 55); g.stroke(); }); key.wrapS = THREE.RepeatWrapping; key.repeat.set(15.8 / 0.13, 1);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(15.8, 0.13), new THREE.MeshStandardMaterial({ map: key, roughness: 0.4, metalness: 0.3 })); stage.add(at(band, CX, -0.08, 2.503));
    for (let i = 0; i < 7; i++) stage.add(at(column(0.3, 2.3), CX - 6.6 + i * 2.2, 0, -1.45));
    stage.add(at(box(14.4, 0.4, 0.9, 0.04, mats.slab), CX, 2.8, -1.45), at(box(14.6, 0.07, 1.0, 0.03, mats.gold), CX, 3.03, -1.45), at(box(14.8, 0.16, 1.1, 0.04, mats.slab), CX, 3.14, -1.45));
  }
  // laurel leaves in gold and green that fly up when a video comes out
  const NC = 46, bits = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), M("#ffffff", { metalness: 0.5, roughness: 0.3 }), NC), dummy = new THREE.Object3D(), seeds = []; bits.castShadow = true; bits.frustumCulled = false;
  for (let i = 0; i < NC; i++) { seeds.push([rnd(), rnd(), rnd(), rnd(), rnd()]); bits.setColorAt(i, new THREE.Color([C.gold, C.gold, C.green, "#f3f0e9"][i % 4])); }
  function setBurst(p) { bits.visible = p > 0.001 && p < 0.999; if (!bits.visible) return; const tt = p * 1.9; for (let i = 0; i < NC; i++) { const [a, b, c, d, e] = seeds[i], ang = a * Math.PI * 2, sp = 0.9 + b * 1.7, vy = 3.6 + c * 3.2; dummy.position.set(Math.cos(ang) * sp * tt, 1.85 + vy * tt - 3.4 * tt * tt, 0.08 + Math.sin(ang) * sp * tt * 0.6); dummy.rotation.set(tt * (3 + d * 6), tt * (2 + e * 5), a * 6); const k = Math.min(1, p * 9) * (1 - Math.pow(p, 4)); dummy.scale.set(0.055 * k, 0.014 * k, 0.11 * k); dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix); } bits.instanceMatrix.needsUpdate = true; }

  const rack = at(box(2.3, 0.14, 2.1, 0.05, mats.marble), 0, 0.07, 0), fresh = video(), stack = [0, 1, 2, 3, 4].map(video);
  // where everything stands
  const P = { bot: [-4.95, 0, 0.1], laptop: [-4.95 + 1.55, 0, 0.55], machine: [0, 0, 0], rack: [3.25, 0, 0.1], cal: [5.75, 0, -0.2], coin: [7.5, 0.8, 0.75] };
  at(bot, ...P.bot); bot.rotation.y = 0.95; bot.scale.setScalar(1.28); at(laptop, ...P.laptop); laptop.rotation.y = -0.62; at(machine, ...P.machine); at(rack, ...P.rack); rack.rotation.y = -0.2; at(cal, ...P.cal); cal.rotation.y = -0.42;
  scene.add(stage, bits, bot, laptop, machine, rack, cal, coin, sheet, fresh, ...stack); coin.visible = !!dof; // the site shows no coin (owner, 28 Dec 2026)
  const slot = (j) => [P.rack[0] - 0.42 + j * 0.2, 0.67, P.rack[2] + 0.66 - j * 0.36];
  const place = (v, j, k = 1) => { const [x, y, z] = slot(j); v.position.set(x, y, z); v.rotation.set(-0.1, -0.32, 0); v.scale.setScalar(k); };

  // one picture of the world. Every value is a plain number, so the same numbers always give the same picture.
  function set(s) {
    const t = s.t ?? 0, typed = s.typed ?? 1, sh = s.sheet ?? 0, hum = s.hum ?? 0, pop = s.pop ?? 0, fly = s.fly ?? 0, newest = s.newest ?? 2;
    setTyped(typed); setDay(s.day ?? 1); setProg(s.prog ?? (pop > 0 ? 1 : hum > 0 ? 0.5 : 0)); setBurst(s.burst ?? 0);
    // agent: taps the keys while it types, blinks, looks up when its video comes out
    const busy = s.typing ?? (typed > 0.001 && typed < 0.999 ? 1 : 0), look = s.look ?? 0;
    head.position.y = 0.86 + Math.sin(t * 2.1) * 0.012 + busy * Math.abs(Math.sin(t * 9)) * 0.012; head.rotation.set(-look * 0.28 + busy * 0.1, look * 0.5, Math.sin(t * 1.3) * 0.02);
    const bl = (t + 0.7) % 3.1; eyes.forEach((e) => e.scale.set(1, bl < 0.14 ? 0.12 : 1 + look * 0.15, 1));
    arms.forEach((p, i) => p.rotation.set(-0.95 - busy * (0.22 + 0.2 * Math.sin(t * 15 + i * 2.4)) + look * (i ? 0.5 : -1.5), 0, (i ? -1 : 1) * 0.12));
    // sheet: lifts off the laptop, arcs to the slot in the machine's front, slides in
    const a = [P.laptop[0] + 0.3, 0.5, P.laptop[2] + 0.1], b = [-0.36, 0.42, 1.5], q = ease(sh / 0.72), r = ease((sh - 0.72) / 0.28);
    sheet.visible = sh > 0.001 && sh < 0.999; sheet.position.set(lerp(a[0], b[0], q), lerp(a[1], b[1], q) + Math.sin(q * Math.PI) * 1.15, lerp(a[2], b[2], q) - r * 1.1); sheet.rotation.set(0, lerp(-0.62, 0, q), Math.sin(q * Math.PI) * -0.25); sheet.scale.setScalar(out(sh / 0.12) * (1 - r * 0.15));
    // machine: shakes a little while it works, lamp glows
    shell.scale.set(1 + hum * Math.sin(t * 31) * 0.012, 1 - hum * Math.sin(t * 31) * 0.016, 1); shell.rotation.z = hum * Math.sin(t * 23) * 0.006; lamp.material.emissiveIntensity = 0.15 + hum * (1.2 + Math.sin(t * 12) * 0.6) + (pop > 0 && fly < 1 ? 0.9 : 0); bits.position.set(P.machine[0], 0, P.machine[2]);
    // the new video rises from the top, then flies to the front of the rack while the others step back
    const up = back(pop), f = ease(fly), from = [0, 1.16 + up * 1.26, 0.08], to = slot(0); label(fresh, newest);
    fresh.visible = pop > 0.001; fresh.position.set(lerp(from[0], to[0], f), lerp(from[1], to[1], f) + Math.sin(f * Math.PI) * 1.0, lerp(from[2], to[2], f)); fresh.rotation.set(lerp(0, -0.1, f), lerp(0, -0.32, f) - Math.sin(f * Math.PI) * 0.5, Math.sin(f * Math.PI) * 0.12); fresh.scale.setScalar(1);
    const have = s.have ?? 4; stack.forEach((v, j) => { label(v, newest - 1 - j); const k = j + f; v.visible = j < have && newest - 1 - j >= 1; place(v, k, k > 3.2 ? clamp(1 - (k - 3.2) / 0.8) : 1); if (k >= 4) v.visible = false; });
    // coin: drops in once, then turns slowly on its edge
    const d = s.drop ?? 1, by = d < 1 ? (1 - bounce(d)) * 5.2 : 0; coin.position.set(P.coin[0] + (s.coinX ?? 0), P.coin[1] + by + Math.sin(t * 1.7) * 0.05, P.coin[2]); coin.rotation.set(0, (s.spin ?? t * 0.9) - 0.5, 0.06); coin.scale.setScalar(s.coinSize ?? 0.74);
    cal.scale.setScalar(s.calSize ?? 1); cal.position.y = (s.calHop ?? 0) * 0.22;
  }
  if (dof) scene.background = tex(8, 512, (g, a, b) => { const gr = g.createLinearGradient(0, 0, 0, b); gr.addColorStop(0, "#fbf8f0"); gr.addColorStop(0.55, "#f6f1e4"); gr.addColorStop(1, "#ead9b8"); g.fillStyle = gr; g.fillRect(0, 0, a, b); }); // a warm morning sky for the film
  let comp, bokeh; if (dof) { comp = new EffectComposer(R, new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType })); comp.setPixelRatio(1); comp.setSize(w, h); bokeh = new BokehPass(scene, cam, { focus: 10, aperture: 0.0004, maxblur: 0.006 }); comp.addPass(new RenderPass(scene, cam)); comp.addPass(bokeh); comp.addPass(new OutputPass()); }
  // the lens: where it stands, what it looks at, how wide it is. With depth of field it is sharp at the thing it looks at.
  function view(px, py, pz, tx, ty, tz, fov = 30, blur = 1) { cam.position.set(px, py, pz); cam.fov = fov; cam.lookAt(tx, ty, tz); cam.updateProjectionMatrix(); if (bokeh) { bokeh.uniforms.focus.value = Math.hypot(px - tx, py - ty, pz - tz); bokeh.uniforms.aperture.value = 0.00042 * blur; } }
  function size(nw, nh) { R.setSize(nw, nh, false); cam.aspect = nw / nh; cam.updateProjectionMatrix(); }
  return { set, view, size, P, draw: () => (comp ? comp.render() : R.render(scene, cam)), renderer: R };
}

// The loop the website shows: a video every few seconds stands in for a video every day.
export function daily(t, period = 4.2) {
  const k = Math.floor(t / period), u = t / period - k, day = (k % 28) + 1, w = (a, b) => clamp((u - a) / (b - a));
  return { t, typed: w(0.0, 0.34) * 0.999 + (u > 0.34 ? 0.001 : 0), typing: u < 0.34 ? 1 : 0, sheet: w(0.3, 0.52), hum: Math.sin(w(0.48, 0.66) * Math.PI), pop: w(0.6, 0.74), fly: w(0.78, 0.97), look: Math.sin(w(0.58, 0.98) * Math.PI), day: day + ease(w(0.84, 0.99)) * 0.999, newest: day + 1, have: Math.min(4, k + 1), prog: u < 0.46 ? 0 : w(0.46, 0.62), burst: w(0.6, 0.9) };
}
