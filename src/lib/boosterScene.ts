// Scène 3D du booster : positions, orientation et poussée viennent des fichiers
// public/data/booster/*.json, exportés du modèle MATLAB (etude_booster_3D.m, option exporter).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

export type View = "follow" | "overview";
export type Flight = {
  pad: number[]; zone: number; tMeco: number;
  t: number[]; e: number[]; n: number[]; h: number[]; be: number[]; bn: number[]; bu: number[];
  f: number[]; v: number[]; q: number[]; p: number[];
  s2: { t: number[]; e: number[]; n: number[]; h: number[] };
};
export type Telemetry = { time: number; end: number; phase: number; h: number; v: number; q: number; f: number; starts: { phase: number; t: number }[] };
export type SceneApi = {
  play(): void; pause(): void; seek(t: number): void; setMission(m: string): void; setView(v: View): void; setRealTime(b: boolean): void; dispose(): void;
};

const L = 41.2, R = 1.83, CG = 14, FOOT = 2.2; // longueur, rayon, centre de gravité, garde au sol [m]
const STAR = 0xe3b866, PAPER = 0xece6da, MUTED = 0x9aa3b5;
// durée à l'écran de chaque phase [s], en lecture normale
const SCREEN: Record<number, number> = { 1: 14, 2: 2.5, 3: 5, 4: 6, 5: 9, 6: 6, 7: 6, 8: 18 };

function idx(a: number[], x: number) {
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m; else hi = m; }
  return lo;
}

const SKY_VERT = `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
// Ciel et Terre ronde calculés pour chaque pixel : intersection du rayon avec une sphère de 6371 km
const SKY_FRAG = `
precision highp float;
varying vec2 vUv;
uniform mat4 uInvProj; uniform mat3 uCam; uniform float uH; uniform vec2 uOff;
float grid(vec2 p, float s){ vec2 q = p / s; vec2 w = fwidth(q); vec2 g = abs(fract(q - 0.5) - 0.5) / max(w, vec2(1e-6)); float a = 1.0 - min(min(g.x, g.y), 1.0); return a * (1.0 - smoothstep(0.12, 0.45, max(w.x, w.y))); }
void main(){
  vec4 v = uInvProj * vec4(vUv, 1.0, 1.0);
  vec3 d = normalize(uCam * (v.xyz / v.w));
  float Re = 6371000.0, H = max(uH, 1.0);
  float air = exp(-H / 9000.0);
  float hor = -sqrt(2.0 * Re * H + H * H) / (Re + H);   // direction de l'horizon
  vec3 space = vec3(0.024, 0.035, 0.066);
  float up = d.y - hor;
  vec3 sky = mix(space, vec3(0.13, 0.25, 0.45), air) + vec3(0.30, 0.42, 0.55) * (exp(-max(up, 0.0) * mix(26.0, 4.5, air)) * mix(0.55, 0.62, air));
  float b = (Re + H) * d.y, c = 2.0 * Re * H + H * H, disc = b * b - c;
  vec3 col = sky;
  vec2 p = vec2(0.0); float t = 0.0; bool hit = d.y < 0.0 && disc > 0.0;
  if (d.y < 0.0) { t = c / (-b + sqrt(max(disc, 0.0))); p = d.xz * t + uOff; }
  float g = 0.32 * grid(p, 100.0) + 0.30 * grid(p, 1000.0) + 0.34 * grid(p, 10000.0);
  if (hit) {
    vec3 sea = mix(vec3(0.050, 0.095, 0.150), vec3(0.075, 0.140, 0.210), air);
    sea += vec3(0.60, 0.66, 0.74) * g * 0.42;
    float far = sqrt(c);                                 // distance de l'horizon
    float haze = smoothstep(0.25, 0.98, t / far);
    col = mix(sea, sky, haze * mix(0.72, 1.0, air));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const FLAME_VERT = `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const FLAME_FRAG = `varying float vY; varying vec3 vN; varying vec3 vV; uniform vec3 uCol; uniform float uA; void main(){ float rim = pow(abs(dot(vN, vV)), 1.4); float a = uA * rim * pow(vY, 1.5); gl_FragColor = vec4(uCol * a, a); }`;

function buildBooster() {
  const g = new THREE.Group();
  const std = (color: number, rough = 0.55, metal = 0.05) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const white = std(0xe9e7e2), dark = std(0x1b1e24, 0.7), metal = std(0x8b8f96, 0.45, 0.6);
  const cyl = (r1: number, r2: number, h: number, y: number, m: THREE.Material, seg = 48) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); c.position.y = y; g.add(c); return c; };
  cyl(R, R, L - 7.4, 2.4 + (L - 7.4) / 2, white);
  cyl(R, R, 5, L - 2.5, dark);
  cyl(R, R * 1.04, 2.4, 1.2, dark);
  for (const y of [13.5, 24]) cyl(R * 1.004, R * 1.004, 0.12, y, metal);
  const race = new THREE.Mesh(new THREE.BoxGeometry(0.35, L - 9, 0.25), white); race.position.set(0, 2.6 + (L - 9) / 2, R + 0.06); g.add(race);
  // neuf tuyères : une au centre, huit autour
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * Math.PI * 2, r = i === 8 ? 0 : 1.25;
    const n = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.46, 1.0, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x4a4d54, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide }));
    n.position.set(Math.cos(a) * r, -0.45, Math.sin(a) * r); g.add(n);
  }
  // ailettes en grille
  const fins: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const hold = new THREE.Group(); hold.rotation.y = Math.PI / 4 + (i * Math.PI) / 2; hold.position.y = L - 6;
    const f = new THREE.Group(); f.position.x = R;
    const bar = (w: number, d: number, x: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, d), metal); m.position.set(x, 0, z); f.add(m); };
    for (let k = 0; k <= 4; k++) bar(1.75, 0.06, 1.05, -0.7 + k * 0.35);
    for (let k = 0; k <= 4; k++) bar(0.06, 1.46, 0.2 + k * 0.43, 0);
    hold.add(f); g.add(hold); fins.push(f);
  }
  // pieds
  const legs: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const hold = new THREE.Group(); hold.rotation.y = (i * Math.PI) / 2; hold.position.y = 1.5;
    const leg = new THREE.Group(); leg.position.x = R + 0.08;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.55, 9.2, 12), dark); s.scale.z = 1.6; s.scale.x = 0.55; s.position.y = 4.6; s.rotation.x = Math.PI; leg.add(s);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.3, 16), dark); foot.position.y = 9.2; leg.add(foot);
    hold.add(leg); g.add(hold); legs.push(leg);
  }
  // deuxième étage et coiffe, jusqu'à la séparation
  const upper = new THREE.Group();
  const umat = new THREE.MeshStandardMaterial({ color: 0xe4e2dc, roughness: 0.55, transparent: true });
  const add = (r1: number, r2: number, h: number, y: number) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 48), umat); c.position.y = y; upper.add(c); };
  add(R, R, 13, L + 6.5); add(2.6, R, 1.6, L + 13.8);
  const prof: THREE.Vector2[] = []; for (let k = 0; k <= 24; k++) { const y = k / 24; prof.push(new THREE.Vector2(y < 0.55 ? 2.6 : 2.6 * Math.sqrt(Math.max(0, 1 - ((y - 0.55) / 0.45) ** 2.2)), L + 14.6 + y * 13)); }
  upper.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), umat)); g.add(upper);
  // flammes : origine à la sortie des tuyères, longueur 1 vers le bas
  const flames = new THREE.Group(); flames.position.y = -0.9; g.add(flames);
  const fl = [[0xff7a2a, 0.5, 1.45, 1.0], [0xffb259, 0.75, 0.95, 0.72], [0xfff0cf, 1.0, 0.55, 0.42]].map(([col, a, w, len]) => {
    const pts: THREE.Vector2[] = []; for (let k = 0; k <= 20; k++) { const y = k / 20; pts.push(new THREE.Vector2(Math.max(0.001, (1 + 0.9 * Math.sin(Math.PI * Math.min(1, y * 1.15)) * 0.7) * (1 - y ** 2.6)), -y)); }
    pts.reverse();
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), new THREE.ShaderMaterial({ vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms: { uCol: { value: new THREE.Color(col) }, uA: { value: a } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.userData = { w, len }; flames.add(m); return m;
  });
  const light = new THREE.PointLight(0xffa25a, 0, 400, 1.6); light.position.y = -6; g.add(light);
  g.children.forEach((c) => (c.position.y -= CG)); // origine au centre de gravité
  return { g, fins, legs, upper, umat, flames: fl, light };
}

export function createBoosterScene(host: HTMLElement, data: Record<string, Flight>, cb: { onTick(t: Telemetry): void; onPlaying(p: boolean): void }): SceneApi {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.autoClear = false;
  const el = renderer.domElement; el.style.display = "block"; el.style.width = "100%"; el.style.height = "100%"; host.appendChild(el);

  // ── vue rapprochée, en mètres, origine au centre de gravité du booster ──
  const near = new THREE.Scene(), camN = new THREE.PerspectiveCamera(40, 1, 1, 60000);
  const ctlN = new OrbitControls(camN, el); ctlN.enablePan = false; ctlN.enableDamping = true; ctlN.minDistance = 45; ctlN.maxDistance = 1500;
  camN.position.set(38, 14, 96);
  near.add(new THREE.HemisphereLight(0xc4d6f0, 0x26303f, 1.5));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-60, 70, 90); near.add(sun);
  const B = buildBooster(); near.add(B.g);
  const ground = new THREE.Group(); near.add(ground);
  const flat = (geo: THREE.BufferGeometry, color: number, y: number, order: number) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = order; return m; };
  const launchPad = new THREE.Group(); launchPad.add(flat(new THREE.CircleGeometry(60, 64), 0x3a4453, 0, 1)); ground.add(launchPad);
  const target = new THREE.Group(); ground.add(target);
  const skyU = { uInvProj: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix3() }, uH: { value: 10 }, uOff: { value: new THREE.Vector2() } };
  const sky = new THREE.Scene(), skyCam = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: skyU, depthTest: false, depthWrite: false })); quad.frustumCulled = false; sky.add(quad);

  // ── vue d'ensemble, en kilomètres ──
  const far = new THREE.Scene(); far.background = new THREE.Color(0x0c1220);
  const camF = new THREE.PerspectiveCamera(38, 1, 0.1, 8000);
  const ctlF = new OrbitControls(camF, el); ctlF.enableDamping = true; ctlF.maxPolarAngle = Math.PI / 2 - 0.01; ctlF.enabled = false;
  const path = new THREE.Group(); far.add(path);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: STAR })); far.add(dot);
  let done: Line2, stage: Line2, span = 100;
  const fat = (p: number[], w: number, color: number, c?: number[]) => {
    const g = new LineGeometry(); g.setPositions(p); if (c) g.setColors(c);
    const l = new Line2(g, new LineMaterial({ color: c ? 0xffffff : color, linewidth: w, vertexColors: !!c })); l.frustumCulled = false; return l;
  };

  let M: Flight = data.rtls, end = 1, time = 0, playing = false, real = false, view: View = "follow", starts: Telemetry["starts"] = [], rate: Record<number, number> = {};

  const free = (o: THREE.Object3D) => { o.traverse((c) => { const m = c as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material | undefined; mt?.dispose?.(); }); o.clear(); };

  function load(m: string) {
    M = data[m]; end = M.t[M.t.length - 1]; starts = []; rate = {};
    M.p.forEach((p, i) => { if (!i || M.p[i - 1] !== p) starts.push({ phase: p, t: M.t[i] }); });
    starts.forEach((s, i) => { rate[s.phase] = ((starts[i + 1]?.t ?? end) - s.t) / SCREEN[s.phase]; });
    // cible
    free(target);
    if (m === "asds") {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(91, 6, 52), new THREE.MeshStandardMaterial({ color: 0x4a525e, roughness: 0.9 })); deck.position.y = -3.05; deck.renderOrder = 1; target.add(deck);
    } else target.add(flat(new THREE.CircleGeometry(M.zone * 1.25, 64), 0x454f5e, 0, 1));
    target.add(flat(new THREE.RingGeometry(M.zone - 1.2, M.zone, 96), STAR, 0.02, 2));
    for (const a of [Math.PI / 4, -Math.PI / 4]) { const x = flat(new THREE.PlaneGeometry(18, 1.6), PAPER, 0.03, 3); x.rotation.z = a; target.add(x); }
    // trajectoires
    free(path);
    const km = (i: number) => [M.e[i] / 1000, M.h[i] / 1000, -M.n[i] / 1000];
    const pos: number[] = [], col: number[] = [], c1 = new THREE.Color(STAR), c2 = new THREE.Color(PAPER);
    M.t.forEach((_, i) => { pos.push(...km(i)); const c = M.f[i] > 0 ? c1 : c2; col.push(c.r, c.g, c.b); });
    const geo = (p: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); return g; };
    path.add(fat(pos, 1.6, 0x3a486a)); done = fat(pos, 3.4, 0, col); path.add(done);
    const sp: number[] = []; M.s2.t.forEach((_, i) => sp.push(M.s2.e[i] / 1000, M.s2.h[i] / 1000, -M.s2.n[i] / 1000));
    stage = fat(sp, 1.8, MUTED); path.add(stage);
    const eMax = Math.max(...M.e) / 1000, hMax = Math.max(...M.h) / 1000; span = Math.max(eMax, hMax);
    const step = m === "asds" ? 50 : 10, n = Math.ceil((span * 1.6) / step / 2) * 2;
    const grid = new THREE.GridHelper(n * step, n, 0x33405e, 0x1d2740); grid.position.x = Math.round(eMax / 2 / step) * step; path.add(grid);
    const mk = (x: number, z: number, c: number) => { const r = new THREE.Mesh(new THREE.RingGeometry(span * 0.012, span * 0.018, 40), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(x, span * 0.001, z); path.add(r); };
    mk(0, 0, PAPER); if (m === "asds") mk(M.pad[0] / 1000, -M.pad[1] / 1000, STAR);
    // altitude projetée au sol
    const sh = M.t.flatMap((_, i) => [M.e[i] / 1000, span * 0.0005, -M.n[i] / 1000]); path.add(new THREE.Line(geo(sh), new THREE.LineBasicMaterial({ color: 0x4b5876 })));
    ctlF.target.set(eMax / 2, hMax * 0.42, 0); camF.position.set(eMax / 2 + span * 0.5, hMax * 0.42 + span * 0.45, span * 1.75);
    ctlF.minDistance = span * 0.2; ctlF.maxDistance = span * 6; dot.scale.setScalar(span * 0.011);
    camF.near = span * 0.01; camF.far = span * 40; camF.updateProjectionMatrix();
  }

  const UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), S = { h: 0, e: 0, n: 0, f: 0, v: 0, q: 0, p: 1, i: 0 };
  function sample() {
    const i = idx(M.t, time), k = Math.min(1, Math.max(0, (time - M.t[i]) / (M.t[i + 1] - M.t[i]))), li = (a: number[]) => a[i] + (a[i + 1] - a[i]) * k;
    S.i = k > 0.999 ? i + 1 : i; S.h = li(M.h); S.e = li(M.e); S.n = li(M.n); S.v = li(M.v); S.q = li(M.q); S.p = M.p[S.i];
    S.f = M.f[i] > 0 && M.f[i + 1] > 0 ? li(M.f) : M.f[S.i]; if (time >= end) S.f = 0;
    dir.set(li(M.be), li(M.bu), -li(M.bn)).normalize();
  }
  function place() {
    sample();
    B.g.quaternion.setFromUnitVectors(UP, dir);
    const gy = -(S.h + CG + FOOT);
    ground.visible = S.h < 40000; ground.position.y = gy;
    launchPad.position.set(-S.e, 0, S.n); target.position.set(M.pad[0] - S.e, 0, S.n - M.pad[1]);
    launchPad.visible = Math.abs(S.e) < 50000 && M !== data.rtls; target.visible = Math.hypot(M.pad[0] - S.e, M.pad[1] - S.n) < 50000;
    const u = S.p === 1 ? 1 : Math.max(0, 1 - (time - M.tMeco) / 3.5); B.upper.visible = u > 0; B.umat.opacity = u; B.umat.depthWrite = u > 0.99;
    const df = Math.min(1, Math.max(0, (time - M.tMeco - 24) / 6)); B.fins.forEach((f) => (f.rotation.z = (1 - df) * (Math.PI / 2)));
    const dl = S.p === 8 ? Math.min(1, Math.max(0, (130 - S.h) / 90)) : 0; B.legs.forEach((l) => (l.rotation.z = -dl * THREE.MathUtils.degToRad(113)));
    const on = S.f > 0, eng = S.f > 3000 ? 9 : S.f > 914 ? 3 : 1, w = eng === 9 ? 1.5 : eng === 3 ? 0.85 : 0.5, vac = 1 + 1.4 * Math.min(1, S.h / 60000);
    // la flamme s'arrête au sol
    const len = Math.min(9 + (S.f / 8000) * 36, (S.h + FOOT - 0.4) / Math.max(0.2, dir.y)), fk = 1 + 0.05 * Math.sin(time * 41) + 0.04 * Math.sin(performance.now() / 23);
    B.flames.forEach((m) => { m.visible = on; m.scale.set(w * m.userData.w * vac, Math.max(0.3, len * m.userData.len * fk), w * m.userData.w * vac); });
    B.light.intensity = on ? 900 * w : 0;
    done.geometry.instanceCount = S.i; stage.visible = time > M.tMeco; if (stage.visible) stage.geometry.instanceCount = idx(M.s2.t, time) + 1;
    dot.position.set(S.e / 1000, S.h / 1000, -S.n / 1000);
  }
  let lastTick = 0;
  function tick(force = false) { const now = performance.now(); if (!force && now - lastTick < 66) return; lastTick = now; cb.onTick({ time, end, phase: S.p, h: S.h, v: S.v, q: S.q, f: S.f, starts }); }

  let W = 1, H = 1;
  function resize() { W = Math.max(1, host.clientWidth); H = Math.max(1, host.clientHeight); renderer.setSize(W, H, false); }
  function draw(v: View, x: number, y: number, w: number, h: number) {
    renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true); renderer.clear();
    const cam = v === "follow" ? camN : camF; cam.aspect = w / h;
    if (v === "follow") {
      cam.fov = w < h ? 52 : 40; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      skyU.uInvProj.value.copy(cam.projectionMatrixInverse); skyU.uCam.value.setFromMatrix4(cam.matrixWorld);
      skyU.uH.value = Math.max(1, S.h + CG + FOOT + cam.position.y);
      skyU.uOff.value.set((S.e % 10000) + cam.position.x, (-S.n % 10000) + cam.position.z);
      renderer.render(sky, skyCam); renderer.clearDepth(); renderer.render(near, cam);
    } else { cam.updateProjectionMatrix(); renderer.render(far, cam); }
  }
  let raf = 0, prev = performance.now(), seen = true, dead = false;
  function frame(now: number) {
    if (dead) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - prev) / 1000); prev = now; if (!seen) return;
    if (playing) { sample(); time = Math.min(end, time + dt * (real ? 1 : rate[S.p])); if (time >= end) { playing = false; cb.onPlaying(false); } }
    place();
    // la caméra ne passe jamais sous le sol
    const dist = camN.position.length(); ctlN.maxPolarAngle = Math.acos(Math.max(-1, Math.min(1, -(S.h + CG + FOOT - 3) / dist)));
    ctlN.update(); ctlF.update();
    draw(view, 0, 0, W, H);
    const iw = Math.min(300, W * 0.34), ih = iw * 0.66; draw(view === "follow" ? "overview" : "follow", W - iw - 12, H - ih - 12, iw, ih);
    if (playing) tick();
  }
  const ro = new ResizeObserver(resize); ro.observe(host);
  const io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; }); io.observe(host);
  load("rtls"); resize(); place(); tick(true); raf = requestAnimationFrame(frame);

  return {
    play() { if (time >= end) time = 0; playing = true; cb.onPlaying(true); },
    pause() { playing = false; cb.onPlaying(false); place(); tick(true); },
    seek(t) { time = Math.max(0, Math.min(end, t)); place(); tick(true); },
    setMission(m) { load(m); time = 0; place(); tick(true); },
    setView(v) { view = v; ctlN.enabled = v === "follow"; ctlF.enabled = v === "overview"; },
    setRealTime(b) { real = b; },
    dispose() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); ctlN.dispose(); ctlF.dispose(); free(near); free(far); free(sky); renderer.dispose(); el.remove(); },
  };
}
