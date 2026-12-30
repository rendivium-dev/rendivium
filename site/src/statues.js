// The home page: four marble statues in one shot, moved by the scroll. Each picture holds light, height and shape side by side (statues/cut.py makes them).
const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FRAG = `precision highp float;
uniform sampler2D uT,uC;uniform vec2 uR,uP,uTilt;uniform vec3 uL,uBg,uC0,uC1,uC2,uFl;uniform float uS,uA,uGain,uCode,uTiles,uFlood,uCell,uPx,uTile,uTs;
float ch(vec2 u,float k){u=clamp(u,.002,.998);return texture2D(uT,vec2((u.x+k)/3.,u.y)).r;}
float r1(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.55);}
vec2 stone(vec2 u){
  vec2 v=u;for(int i=0;i<4;i++)v=u+uTilt*(ch(v,1.)-.45);
  if(v.x<0.||v.y<0.||v.x>1.||v.y>1.)return vec2(0.);
  float m=ch(v,2.),l=ch(v,0.);vec2 g=vec2(0.);
  for(int i=1;i<4;i++){vec2 e=vec2(1./uA,1.)*.0083*float(i);g+=vec2(ch(v-vec2(e.x,e.y*.4),1.)-ch(v+vec2(e.x,e.y*.4),1.),ch(v-vec2(-e.x*.4,e.y),1.)-ch(v+vec2(-e.x*.4,e.y),1.));}
  vec3 n=normalize(vec3(g/6.,.063));
  float d=max(dot(n,normalize(uL)),0.);float x=l*(.4+.95*d)*uGain;x=x<.6?x:.6+.4*(1.-exp(-(x-.6)/.4));return vec2(x,m);}
vec3 ramp(float x){return x<.5?mix(uC0,uC1,x*2.):mix(uC1,uC2,x*2.-1.);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uR.y-gl_FragCoord.y);vec3 col=uBg;
  vec2 q=(p-uP)/uS+vec2(uA*.5,.5);
  vec2 s=vec2(0.);vec2 t=floor(q/uTs),grid=ceil(vec2(uA,1.)/uTs);float show=1.;
  if(uTiles<1.){float id=(t.y*grid.x+t.x)/(grid.x*grid.y);show=step(id,uTiles);}
  if(show>.5)s=stone(q/vec2(uA,1.));
  else{vec2 c=(floor(q/uPx)+.5)*uPx;s=stone(c/vec2(uA,1.));s.x*=.36;}
  vec3 st=ramp(s.x);
  col=mix(col,st,s.y);
  if(uCode>0.){vec2 cs=vec2(uCell*.6,uCell),c=floor(p/cs);vec2 w=stone(((c+.5)*cs-uP)/uS/vec2(uA,1.)+.5);
    float g=texture2D(uC,fract((c+fract(p/cs))/vec2(96.,48.))).r;
    vec3 tx=uBg+(mix(uC1,uC2,w.x)-uBg)*g*w.y*smoothstep(.02,.6,w.x)*1.25;
    float k=step(r1(c)*.999,uCode);col=mix(col,tx,k);}
  if(uFlood>0.){vec2 f=floor(p/uTile),n=ceil(uR/uTile);col=mix(col,uFl,step((f.y*n.x+f.x+1.)/(n.x*n.y),uFlood));}
  gl_FragColor=vec4(col,1.);}`;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const DARK = "#0f1812", GREEN = "#3ddb35";
const lerp = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);
const at = (u, a, b) => ease(Math.min(1, Math.max(0, (u - a) / (b - a))));
// what the agent writes: a real little video project, the same kind the docs show
const CODE = `<div id="stage" data-composition-id="daily" data-start="0" data-duration="12" data-width="1920" data-height="1080"><h1 class="clip" data-start="0" data-duration="4" data-track-index="1">Your product, today</h1><img class="clip" src="shot.png" data-start="4" data-duration="5" data-track-index="1"><audio src="music.mp3" data-start="0" data-duration="12" data-track-index="2"></audio></div><script>const tl = gsap.timeline({ paused: true }); tl.from("h1", { y: 80, opacity: 0, duration: 0.8 }); tl.from("img", { scale: 1.2, duration: 1.2 }, 4); window.__timelines["daily"] = tl;</script> `;

export function statues(track, still) {
  const screen = track.querySelector(".screen"), cv = screen.querySelector(".stone"), ov = screen.querySelector(".boxes"), cx = ov.getContext("2d");
  const caps = [...screen.querySelectorAll("[data-a]")], big = [...screen.querySelectorAll(".big")];
  const gl = cv.getContext("webgl", { antialias: false, preserveDrawingBuffer: true });
  let W = 0, H = 0, R = 1, phone = false, room = 400;
  const fit = () => {
    phone = innerWidth < 760;
    big.forEach((e) => { e.style.fontSize = ""; if (phone) return; e.style.fontSize = "100px"; const w = e.firstElementChild.getBoundingClientRect().width; e.style.fontSize = Math.min((100 * (screen.clientWidth - 56)) / w, innerHeight * 0.185) + "px"; });
  };
  const size = () => {
    W = screen.clientWidth; H = screen.clientHeight; R = Math.min(devicePixelRatio || 1, phone ? 2 : 1.5);
    for (const c of [cv, ov]) { c.width = Math.round(W * R); c.height = Math.round(H * R); } fit(); room = Math.max(220, caps[0].querySelector(".say").offsetTop - 76);
  };
  if (!gl) { document.body.classList.add("nogl"); fit(); addEventListener("resize", fit); return; }

  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "a"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "a"), 2, gl.FLOAT, false, 0, 0);
  const U = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(pr, k))) });
  const tex = (src, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const S = {};
  const load = (n) => { if (S[n]) return S[n]; const s = (S[n] = {}), i = new Image(); i.onload = () => { s.t = tex(i, gl.CLAMP_TO_EDGE); s.a = i.width / 3 / i.height; if (n === "athena") { track.classList.add("ready"); ["marcus", "caligula", "socrates"].forEach(load); } }; i.src = `/statues/${n}.webp`; return s; };
  const page = document.createElement("canvas"); page.width = 2048; page.height = 1024;
  { const c = page.getContext("2d"), w = 2048 / 96, h = 1024 / 48; c.fillStyle = "#000"; c.fillRect(0, 0, 2048, 1024); c.fillStyle = "#fff"; c.font = `700 ${h * 0.98}px ui-monospace, Consolas, Menlo, monospace`; c.textAlign = "center"; c.textBaseline = "middle"; const t = CODE.replace(/ /g, "·"); for (let y = 0; y < 48; y++) for (let x = 0; x < 96; x++) c.fillText(t[(y * 96 + x) % t.length], (x + 0.5) * w, (y + 0.55) * h); }
  const code = tex(page, gl.REPEAT);
  gl.uniform1i(U.uT, 0); gl.uniform1i(U.uC, 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, code); gl.activeTexture(gl.TEXTURE0);

  // where the boxes look on the first statue: share of the picture, then the box size
  const LOOK = [[0.59, 0.18, 54], [0.22, 0.115, 34], [0.55, 0.305, 44], [0.53, 0.08, 36], [0.74, 0.385, 44], [0.18, 0.24, 38], [0.87, 0.45, 36], [0.45, 0.6, 32], [0.3, 0.79, 34], [0.12, 0.9, 40], [0.78, 0.65, 28], [0.35, 0.42, 30]];
  const box = Array.from({ length: 6 }, (_, i) => ({ k: i * 2, x: LOOK[i * 2][0], y: LOOK[i * 2][1], s: LOOK[i * 2][2], next: 900 + i * 430 }));
  const put = (sc) => { const g = S[sc.n]; return (u, v) => [sc.x + (u - 0.5) * g.a * sc.s, sc.y + (v - 0.5) * sc.s]; };

  function scene(u, mx, my) {
    const sm = phone ? room : H * 0.79, low = phone ? room : H * 0.75, top = phone ? 70 : 76, cy = top + sm / 2, mid = top + low / 2, base = { x: W / 2, y: cy, s: sm, gain: 1.12, code: 0, tiles: 1, flood: 0, bg: DARK, tilt: [mx * 0.09, my * 0.05], l: [-0.55 + mx * 1.6, -0.5 + my, 0.8], c: [DARK, "#1d9a24", "#e2ffdc"], n: "athena" };
    if (u < 1.75) { // up to the face of Athena
      const z = at(u, 0.35, 1.75), s = sm * Math.pow(5.4, z * z), a = S.athena?.a || 0.44, ex = 0.6, ey = 0.17, k = Math.min(1, z * 2.2), X0 = base.x + (ex - 0.5) * a * sm, Y0 = base.y + (ey - 0.5) * sm;
      base.x = lerp(X0, W / 2, k) - (ex - 0.5) * a * s; base.y = lerp(Y0, H * 0.42, k) - (ey - 0.5) * s; base.s = s; base.tilt[0] += -0.05 * z; base.gain *= 1 - at(u, 1.2, 1.68);
    } else if (u < 3.95) {
      const i = at(u, 1.75, 2.35), o = at(u, 3.55, 3.95), d = at(u, 1.8, 3.9); base.n = "marcus"; base.s = low * lerp(0.95, 1.01, d); base.y = mid;
      base.gain = 1.2 * i * (1 - o); base.code = 1 - at(u, 2.65, 3.3); base.tilt[0] += lerp(-0.1, 0.1, d); base.l = [lerp(-1.5, 1.1, d) + mx, -0.55 + my, 0.75];
    } else if (u < 6.15) {
      const d = at(u, 3.95, 5.9); base.n = "caligula"; base.s = low * lerp(0.95, 1.01, d); base.y = mid; base.gain = 1.1 * at(u, 3.95, 4.2) * (1 - at(u, 5.3, 5.56)); base.tilt[0] += lerp(0.08, -0.08, d); base.l = [lerp(1, -1, d) + mx, -0.6 + my, 0.8];
      base.flood = Math.max(0, (u - 5.55) / 0.55);
    } else {
      const i = at(u, 6.1, 6.9), d = at(u, 6.1, 8.2); base.n = "socrates"; base.bg = GREEN; base.c = ["#0c130e", "#6d756c", "#fffef8"]; base.s = Math.min(H * 0.69, (W * (phone ? 0.98 : 0.62)) / 0.816) * lerp(0.94, 1.04, d); base.y = lerp(H * 1.5, (phone ? cy : H * 0.44), i);
      base.tilt[0] += lerp(0.07, -0.05, d); base.l = [lerp(1.4, -0.5, d) + mx, -0.75 + my, 0.8]; base.gain = 1.2;
    }
    if (base.n !== "socrates") base.tilt = base.tilt.map((v) => v * 0.45);
    return base;
  }

  const seen = new Set();
  function boxes(sc, u, now) {
    cx.setTransform(R, 0, 0, R, 0, 0); cx.clearRect(0, 0, W, H); const f = track.classList.contains("ready") ? 1 - at(u, 0.25, 0.55) : 0;
    const label = (t, x, y) => { cx.font = '600 11px "Instrument Sans Variable", sans-serif'; cx.fillStyle = "#f6f5f0"; cx.fillText(t, x, y); };
    if (f > 0 && sc.n === "athena") {
      const P = put(sc); cx.globalAlpha = f;
      const pts = box.slice(0, phone ? 4 : 6).map((b, i) => {
        if (!still && now > b.next) { let k; do k = (Math.random() * LOOK.length) | 0; while (box.some((o) => o.k === k)); b.k = k; b.next = now + 1500 + Math.random() * 2400; }
        const [lx, ly, ls] = LOOK[b.k]; b.x += (lx - b.x) * 0.16; b.y += (ly - b.y) * 0.16; b.s += (ls - b.s) * 0.16; const [x, y] = P(b.x, b.y); return [x, y, b.s * (sc.s / 760), i];
      });
      cx.strokeStyle = "#f6f5f088"; cx.lineWidth = 0.8; cx.beginPath(); pts.forEach(([x, y], i) => (i ? cx.lineTo(x, y) : cx.moveTo(x, y))); cx.stroke();
      const no = still ? 214 : Math.floor(now / 1000 * 30) % 600; cx.imageSmoothingEnabled = false;
      for (const [x, y, s, i] of pts) { const a = x - s / 2, b = y - s / 2, n = 7; tiny.drawImage(cv, a * R, b * R, s * R, s * R, 0, 0, n, n); cx.drawImage(mini, 0, 0, n, n, a, b, s, s); cx.strokeStyle = "#f6f5f0"; cx.lineWidth = 1.4; cx.strokeRect(a, b, s, s); if (i < 3) label("frame " + String((no + i * 37) % 600).padStart(3, "0"), a + s + 6, b + 9); }
      cx.globalAlpha = 1;
    }
    if (sc.n === "caligula") { // one thin frame around the whole statue, its number runs with the scroll
      const g = at(u, 4.15, 4.5) * (1 - at(u, 5.3, 5.5)), h = sc.s * 1.03, w = Math.min(S.caligula.a * sc.s * 1.12, W - 24), X = sc.x - w / 2, Y = sc.y - h / 2;
      if (g > 0) { cx.globalAlpha = g; cx.strokeStyle = "#f6f5f0"; cx.lineWidth = 1.4; cx.strokeRect(X, Y, w, h); label("frame " + String(Math.round(Math.min(1, Math.max(0, (u - 4.15) / 1.25)) * 600)).padStart(3, "0"), X + 10, Y + h - 12); cx.globalAlpha = 1; }
    }
  }
  const mini = document.createElement("canvas"); mini.width = mini.height = 7; const tiny = mini.getContext("2d");

  const u3 = (n, h) => gl.uniform3fv(U[n], hex(h));
  let was = 0, u = 0, mx = 0, my = 0, tx = 0, ty = 0, on = true;
  const goal = () => Math.max(0, -track.getBoundingClientRect().top / innerHeight);
  if (!still) addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; } });
  new IntersectionObserver(([e]) => (on = e.isIntersecting)).observe(track);
  addEventListener("resize", () => { if (innerWidth !== W || Math.abs(screen.clientHeight - H) > 1) size(); }); document.fonts.ready.then(size); size(); u = goal(); load("athena");

  function frame(now) {
    requestAnimationFrame(frame); if (!on) return;
    const g = goal(), dt = Math.min(200, now - was), k = 1 - Math.exp(-dt / 110), m = 1 - Math.exp(-dt / 260); was = now; u = still || Math.abs(g - u) > 3 ? g : u + (g - u) * k; mx += (tx - mx) * m; my += (ty - my) * m;
    caps.forEach((e) => { const a = +e.dataset.a, b = +e.dataset.b, o = (a < 0 ? 1 : at(u, a, a + 0.3)) * (1 - at(u, b - 0.3, b)); e.style.opacity = o; e.style.visibility = o < 0.01 ? "hidden" : "visible"; e.style.setProperty("--y", ((1 - o) * (u > (a + b) / 2 ? -40 : 40)).toFixed(1) + "px"); });
    document.body.classList.toggle("lit", u > 5.95); document.body.classList.toggle("near", u > 0.8 && u < 1.6);
    const sway = still ? 0 : Math.sin(now / 2600) * 0.16, sc = scene(u, mx + sway, my), st = S[sc.n]; if (!st?.t) { gl.clearColor(...hex(sc.bg), 1); gl.clear(gl.COLOR_BUFFER_BIT); cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, ov.width, ov.height); return; }
    gl.viewport(0, 0, cv.width, cv.height); gl.bindTexture(gl.TEXTURE_2D, st.t);
    gl.uniform2f(U.uR, cv.width, cv.height); gl.uniform2f(U.uP, sc.x * R, sc.y * R); gl.uniform2f(U.uTilt, ...sc.tilt); gl.uniform3f(U.uL, ...sc.l); gl.uniform1f(U.uS, sc.s * R); gl.uniform1f(U.uA, st.a); gl.uniform1f(U.uGain, sc.gain); gl.uniform1f(U.uCode, sc.code); gl.uniform1f(U.uTiles, sc.tiles); gl.uniform1f(U.uFlood, sc.flood); gl.uniform1f(U.uCell, (phone ? 7 : 9) * R); gl.uniform1f(U.uPx, 0.028); gl.uniform1f(U.uTs, 0.125); gl.uniform1f(U.uTile, Math.ceil((phone ? 62 : 120) * R));
    u3("uBg", sc.bg); u3("uC0", sc.c[0]); u3("uC1", sc.c[1]); u3("uC2", sc.c[2]); u3("uFl", GREEN); gl.drawArrays(gl.TRIANGLES, 0, 3); boxes(sc, u, now);
  }
  requestAnimationFrame(frame);
}
