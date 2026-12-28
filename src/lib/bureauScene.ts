// Scène 3D de la fusée sur le bureau : positions, orientation, poussée et tags détectés
// viennent des fichiers public/data/fusee-bureau/*.json, exportés du simulateur (export_site.py).
// Tout est construit dans le repère du simulateur (z vers le haut), puis basculé pour three.js.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

export type BureauView = "room" | "camera";
export type BureauFlight = {
  ok: boolean; ecart: number; t: number[]; x: number[]; y: number[]; z: number[];
  qw: number[]; qx: number[]; qy: number[]; qz: number[]; gx: number[]; gy: number[];
  T: number[]; v: number[]; tags: number[]; ph: number[];
};
export type BureauTelemetry = { time: number; end: number; phase: number; h: number; d: number; v: number; f: number; tags: number; ok: boolean };
export type BureauApi = {
  play(): void; pause(): void; seek(t: number): void; setFlight(id: string): void; setView(v: BureauView): void; setSlow(b: boolean): void; dispose(): void;
};

const DESK = 0.75, FOOT = 0.27, TMAX = 19;
const STAR = 0xe3b866;

function idx(a: number[], x: number) {
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m; else hi = m; }
  return lo;
}
const std = (color: number, roughness = 0.6, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function wood() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d")!; g.fillStyle = "#8a5f3c"; g.fillRect(0, 0, 1024, 512);
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 420; i++) {
    g.strokeStyle = rnd() > 0.5 ? `rgba(48,28,14,${0.05 + rnd() * 0.12})` : `rgba(214,164,112,${0.03 + rnd() * 0.08})`;
    g.lineWidth = 0.6 + rnd() * 2.6; const y = rnd() * 512, a = rnd() * 7;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(340, y + a, 680, y - a, 1024, y + rnd() * 5); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function buildRoom(root: THREE.Group, target: THREE.Texture) {
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  const box = (w: number, d: number, h: number, m: THREE.Material, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, d, h), m, x, y, z);
  const black = std(0x1d222b, 0.6), orange = std(0xd9622b, 0.5);
  const floor = add(new THREE.CircleGeometry(4.5, 64), std(0x1b2438, 0.95), 0, 0, 0); floor.castShadow = false;
  const wall = add(new THREE.PlaneGeometry(9, 5), std(0x25304a, 1), 0, 0.95, 2.5); wall.rotation.x = Math.PI / 2; wall.castShadow = false;
  box(1.7, 0.84, 0.039, new THREE.MeshStandardMaterial({ map: wood(), roughness: 0.65 }), 0.1, 0, DESK - 0.02);
  for (const x of [-0.68, 0.88]) for (const y of [-0.36, 0.36]) box(0.05, 0.05, 0.71, black, x, y, 0.355);
  const sheet = add(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshStandardMaterial({ map: target, roughness: 0.9 }), 0, 0, DESK + 0.001); sheet.castShadow = false;
  // écran, clavier, tasse, livres
  box(0.54, 0.024, 0.32, black, 0.6, 0.33, DESK + 0.24);
  const scr = box(0.516, 0.004, 0.296, new THREE.MeshStandardMaterial({ color: 0x0c1220, emissive: 0x22375f, emissiveIntensity: 0.9 }), 0.6, 0.317, DESK + 0.24); scr.castShadow = false;
  box(0.04, 0.02, 0.1, black, 0.6, 0.35, DESK + 0.05); box(0.2, 0.14, 0.01, black, 0.6, 0.33, DESK + 0.005);
  box(0.38, 0.12, 0.018, black, 0.6, 0.03, DESK + 0.009);
  add(new THREE.CylinderGeometry(0.038, 0.038, 0.09, 40), orange, -0.55, 0.22, DESK + 0.045).rotation.x = Math.PI / 2;
  box(0.18, 0.24, 0.024, std(0x2b5a80), -0.52, -0.12, DESK + 0.012);
  box(0.16, 0.22, 0.02, std(0xcabf9f), -0.51, -0.12, DESK + 0.034).rotation.z = 0.157;
}

const JET_V = `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const JET_F = `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float a = 0.75 * pow(abs(dot(vN, vV)), 1.3) * pow(vY, 1.3); gl_FragColor = vec4(vec3(0.55, 0.78, 1.0) * a, a); }`;

function buildRocket() {
  const g = new THREE.Group();
  const white = std(0xeceae4, 0.45), orange = std(0xd9622b, 0.45), dark = std(0x23272f, 0.6), metal = std(0x8d929a, 0.35, 0.7);
  const cyl = (r1: number, r2: number, z0: number, z1: number, m: THREE.Material, parent: THREE.Object3D = g) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, z1 - z0, 48), m); o.rotation.x = Math.PI / 2; o.position.z = (z0 + z1) / 2; o.castShadow = true; parent.add(o); return o; };
  cyl(0.042, 0.042, -0.17, 0.17, white); cyl(0.0425, 0.0425, 0.06, 0.1, orange);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), orange); nose.scale.set(0.0419, 0.0419, 0.09); nose.position.z = 0.17; nose.castShadow = true; g.add(nose);
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.024, 0.024), dark); lens.position.set(0.048, 0, -0.13); g.add(lens);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, p = new THREE.Vector3(0.042 * Math.cos(a), 0.042 * Math.sin(a), -0.13), q = new THREE.Vector3(0.13 * Math.cos(a), 0.13 * Math.sin(a), -0.262), d = q.clone().sub(p);
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, d.length(), 12), dark); l.position.copy(p).addScaledVector(d, 0.5); l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); l.castShadow = true; g.add(l);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), dark); f.position.set(q.x, q.y, -FOOT + 0.008); f.castShadow = true; g.add(f);
  }
  // tuyère orientable et jet d'air
  const gimbal = new THREE.Group(); gimbal.position.z = -0.17; g.add(gimbal);
  cyl(0.026, 0.031, -0.042, 0, metal, gimbal);
  const pts: THREE.Vector2[] = []; for (let k = 0; k <= 16; k++) { const y = k / 16; pts.push(new THREE.Vector2(Math.max(0.0005, 0.024 * (1 - y ** 2.2)), -y)); } pts.reverse();
  const jet = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), new THREE.ShaderMaterial({ vertexShader: JET_V, fragmentShader: JET_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  jet.rotation.x = Math.PI / 2; jet.position.z = -0.042; jet.layers.set(1); gimbal.add(jet); // couche 1 : la caméra embarquée ne le voit pas
  // caméra embarquée : mêmes position et champ que dans la simulation
  const eye = new THREE.PerspectiveCamera(80, 4 / 3, 0.02, 30); eye.position.set(0.055, 0, -0.15); g.add(eye);
  return { g, gimbal, jet, eye };
}

export async function createBureauScene(host: HTMLElement, data: Record<string, BureauFlight>, cb: { onTick(t: BureauTelemetry): void; onPlaying(p: boolean): void }): Promise<BureauApi> {
  const tex = await new THREE.TextureLoader().loadAsync("/data/fusee-bureau/cible.png"); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const el = renderer.domElement; el.style.display = "block"; el.style.width = "100%"; el.style.height = "100%"; host.appendChild(el);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x141c2e);
  const root = new THREE.Group(); root.rotation.x = -Math.PI / 2; scene.add(root);
  scene.add(new THREE.HemisphereLight(0xb9cbea, 0x2a2f3c, 1.1));
  const lamp = new THREE.SpotLight(0xffe2b8, 42, 8, 0.62, 0.55, 2); lamp.position.set(-1.1, 3.1, 1.3); lamp.target.position.set(0.1, 0.9, 0); scene.add(lamp, lamp.target);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.camera.near = 0.8; lamp.shadow.camera.far = 6; lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.004;
  buildRoom(root, tex);
  const R = buildRocket(); root.add(R.g);

  const cam = new THREE.PerspectiveCamera(38, 1, 0.05, 40); cam.layers.enable(1);
  const ctl = new OrbitControls(cam, el); ctl.enablePan = false; ctl.enableDamping = true; ctl.minDistance = 0.7; ctl.maxDistance = 4.2; ctl.minPolarAngle = 0.15; ctl.maxPolarAngle = 1.62; ctl.minAzimuthAngle = -1.35; ctl.maxAzimuthAngle = 1.35;
  // cadrage de départ
  ctl.target.set(0.12, 1.36, 0); cam.position.set(-0.95, 1.86, 2.75);

  const line = (color: number, w: number, o: number) => { const l = new Line2(new LineGeometry(), new LineMaterial({ color, linewidth: w, transparent: true, opacity: o })); l.frustumCulled = false; l.layers.set(1); root.add(l); return l; };
  const whole = line(0x9aa3b5, 1.4, 0.45), done = line(STAR, 3, 1);

  let F: BureauFlight = data.calme, end = 1, time = 0, playing = false, slow = false, view: BureauView = "room";
  const S = { h: 0, d: 0, v: 0, f: 0, i: 0 }, q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
  function load(id: string) {
    F = data[id]; end = F.t[F.t.length - 1];
    const p = F.t.flatMap((_, i) => [F.x[i], F.y[i], F.z[i]]);
    for (const l of [whole, done]) { l.geometry.dispose(); l.geometry = new LineGeometry(); l.geometry.setPositions(p); }
  }
  function place() {
    const i = idx(F.t, time), k = Math.min(1, Math.max(0, (time - F.t[i]) / (F.t[i + 1] - F.t[i]))), li = (a: number[]) => a[i] + (a[i + 1] - a[i]) * k;
    S.i = k > 0.999 ? i + 1 : i; S.h = Math.max(0, li(F.z) - FOOT - DESK); S.d = Math.hypot(li(F.x), li(F.y)); S.v = li(F.v); S.f = li(F.T);
    R.g.position.set(li(F.x), li(F.y), li(F.z));
    q0.set(F.qx[i], F.qy[i], F.qz[i], F.qw[i]); q1.set(F.qx[i + 1], F.qy[i + 1], F.qz[i + 1], F.qw[i + 1]); R.g.quaternion.slerpQuaternions(q0, q1, k);
    // la poussée est inclinée de (gx, gy) : la sortie de tuyère part à l'opposé
    R.gimbal.rotation.set(-THREE.MathUtils.degToRad(li(F.gy)), THREE.MathUtils.degToRad(li(F.gx)), 0);
    const a = S.f / TMAX; R.jet.visible = a > 0.03; R.jet.scale.set(1, Math.max(0.01, 0.2 * a * (1 + 0.05 * Math.sin(time * 90))), 1);
    done.geometry.instanceCount = S.i;
  }
  let last = 0;
  function tick(force = false) { const n = performance.now(); if (!force && n - last < 66) return; last = n; cb.onTick({ time, end, phase: F.ph[S.i], h: S.h, d: S.d, v: S.v, f: S.f, tags: F.tags[S.i], ok: F.ok }); }

  let W = 1, H = 1;
  function resize() { W = Math.max(1, host.clientWidth); H = Math.max(1, host.clientHeight); renderer.setSize(W, H, false); }
  function draw(v: BureauView, x: number, y: number, w: number, h: number) {
    renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true);
    const c = v === "room" ? cam : R.eye; c.aspect = w / h; if (v === "room") c.fov = w < h ? 50 : 38; c.updateProjectionMatrix();
    renderer.render(scene, c);
  }
  let raf = 0, prev = performance.now(), seen = true, dead = false;
  function frame(now: number) {
    if (dead) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - prev) / 1000); prev = now; if (!seen) return;
    if (playing) { time = Math.min(end, time + dt * (slow ? 0.25 : 1)); if (time >= end) { playing = false; cb.onPlaying(false); tick(true); } }
    place(); ctl.update();
    draw(view, 0, 0, W, H);
    const iw = Math.min(280, W * 0.34), ih = iw * 0.75; draw(view === "room" ? "camera" : "room", W - iw - 12, H - ih - 12, iw, ih);
    if (playing) tick();
  }
  const ro = new ResizeObserver(resize); ro.observe(host);
  const io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; }); io.observe(host);
  load("calme"); resize(); place(); tick(true); raf = requestAnimationFrame(frame);

  return {
    play() { if (time >= end) time = 0; playing = true; cb.onPlaying(true); },
    pause() { playing = false; cb.onPlaying(false); place(); tick(true); },
    seek(t) { time = Math.max(0, Math.min(end, t)); place(); tick(true); },
    setFlight(id) { load(id); time = 0; place(); tick(true); },
    setView(v) { view = v; ctl.enabled = v === "room"; },
    setSlow(b) { slow = b; },
    dispose() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); ctl.dispose(); tex.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.MeshStandardMaterial | undefined; mt?.map?.dispose?.(); mt?.dispose?.(); });
      renderer.dispose(); el.remove();
    },
  };
}
