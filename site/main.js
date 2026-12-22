import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { toCreasedNormals } from "./vendor/utils/BufferGeometryUtils.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const TEAL = 0x2fd6c3, AMBER = 0xffb03a, RED = 0xff5a4d;
const WATCH = 4; // mm: amber below
// hit: gap [mm] under which the original run knocks; only on runs where the robot was seen or heard to hit.
// view: camera for the look inside, placed to see the closest point side-on.
const ROUNDS = [
  { id: "sway", name: "Side-to-side sway", answer: "rods", hit: 2, view: [345, 60, 175], verdict: "It's the rods.",
    why: "The head keeps more than 1.5 cm of room. The rods that carry it swing into the rim, on both sides.",
    fixed: "The rods now stop short of the rim, in the same rhythm." },
  { id: "headbang", name: "Headbang", answer: "head", hit: 2, view: [-110, -350, 215], verdict: "It's the back of the head.",
    why: "Each bang throws the head back, straight into the rim.", fixed: "It still bangs its head. The rim is no longer in the way." },
  { id: "downcast", name: "Downcast", answer: "nothing", hit: null, view: [-60, -350, 185], verdict: "Nothing hits.",
    why: "A rod gets even closer than in the sway, but slowly. Speed makes the bonk. SafeShell leaves this move untouched." },
  { id: "lonely", name: "Lonely", answer: "head", hit: 0.5, view: [360, 40, 190], verdict: "It's the right cheek.",
    why: "The head turns left and the bottom of its right cheek touches the rim.", fixed: "The cheek now passes over the rim." },
  { id: "fear", name: "Fear", answer: "head", hit: 2.3, view: [70, 355, 205], verdict: "It's the back of the head.",
    why: "The command stays 5 mm clear of the shell. The head overshoots it.", fixed: "SafeShell predicts the overshoot and leaves room for it." },
];
const css = (c) => "#" + c.toString(16).padStart(6, "0");
const isHit = (g) => S.run === "original" && g < (R().hit ?? -Infinity);
const colorOf = (g) => (isHit(g) ? RED : g < WATCH ? AMBER : TEAL);
const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); });

const [robot, gltf, ...motions] = await Promise.all([json("data/robot.json"), new GLTFLoader().loadAsync("data/robot.glb"), ...ROUNDS.map((r) => json(`data/${r.id}.json`))])
  .catch((e) => { $("#move").textContent = "The robot could not be loaded. Reload the page."; throw e; });

const renderer = new THREE.WebGLRenderer({ canvas: $("#stage"), antialias: true, alpha: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 10, 4000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 180, maxDistance: 1500 });
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3c44, 1.9));
const key = new THREE.DirectionalLight(0xfff2df, 2.2); key.position.set(400, -300, 700); scene.add(key);
const rim = new THREE.DirectionalLight(0x7fe9ff, 1.1); rim.position.set(-400, 300, 200); scene.add(rim);

const row12 = (a, o = 0) => new THREE.Matrix4().set(...a.slice(o, o + 12), 0, 0, 0, 1);
const geo = {};
gltf.scene.traverse((o) => { if (o.isMesh) { geo[o.name] = toCreasedNormals(o.geometry, 0.6); } });
const MAT = {
  light: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2c3338, roughness: 0.45 }),
  shell: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.6, transparent: true, side: THREE.DoubleSide }),
};

const body = new THREE.Group(), fixed = new THREE.Group(), foot = new THREE.Group(); // body turns on the foot
body.add(fixed); scene.add(body, foot);
const mesh = (name, mat, parent) => { if (geo[name]) { const m = new THREE.Mesh(geo[name], mat); parent.add(m); return m; } };
for (const n of ["base", "inner"]) for (const k of ["light", "dark"]) mesh(`${n}_${k}`, MAT[k], n === "base" ? foot : fixed);
const shell = mesh("shell_light", MAT.shell, fixed); shell.renderOrder = 2;

const still = (o) => { o.matrixAutoUpdate = false; return o; };
const X = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3();

// A posed robot: head, antennas, rods and horns. The ghost has a see-through head and rods only.
class Rig {
  constructor(ghost) {
    this.group = new THREE.Group(); body.add(this.group);
    const g = ghost && new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.16, depthWrite: false });
    this.head = still(new THREE.Group()); this.group.add(this.head);
    for (const k of ["light", "dark"]) mesh(`head_${k}`, g || MAT[k], this.head);
    this.ants = ["right", "left"].map((s) => {
      const p = still(new THREE.Group()), a = new THREE.Group();
      p.matrix.copy(row12(robot.antennas[s])); p.add(a); this.head.add(p);
      for (const k of ["light", "dark"]) mesh(`${s}antenna_${k}`, g || MAT[k], a);
      return a;
    });
    this.rods = Array.from({ length: 6 }, () => {
      const mat = ghost ? new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.45 })
        : new THREE.MeshStandardMaterial({ color: 0xc9d2d4, roughness: 0.35, metalness: 0.3 });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 1, 14), mat);
      this.group.add(m); return m;
    });
    this.balls = ghost ? [] : Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(5, 14, 10), MAT.dark); this.group.add(m); return m; });
    this.horns = ghost ? [] : robot.horns.map((T) => { const p = still(new THREE.Group()), h = new THREE.Group(); p.matrix.copy(row12(T)); p.add(h); this.group.add(p); mesh("horn_dark", MAT.dark, h); return h; });
  }
  pose(f, alert) {
    this.head.matrix.copy(row12(f.head)); this.head.matrix.elements[14] += robot.headZ;
    this.head.matrixWorldNeedsUpdate = true;
    this.ants.forEach((a, i) => (a.rotation.z = -f.ant[i])); // the robot turns opposite to the URDF joint
    this.rods.forEach((m, i) => {
      va.fromArray(f.low, 3 * i); vb.fromArray(f.top, 3 * i);
      m.position.copy(va).add(vb).multiplyScalar(0.5);
      m.scale.y = va.distanceTo(vb);
      m.quaternion.setFromUnitVectors(X, vb.clone().sub(va).normalize());
      if (this.balls.length) {
        this.balls[2 * i].position.copy(va); this.balls[2 * i + 1].position.copy(vb);
        const c = alert && i === f.rod && f.gap < 7 ? colorOf(f.gap) : null;
        m.material.color.setHex(c ?? 0xc9d2d4); m.material.emissive.setHex(c ?? 0); m.material.emissiveIntensity = 0.6;
      }
    });
    this.horns.forEach((h, i) => (h.rotation.z = f.motors[i]));
  }
}
const rig = new Rig(false), ghost = new Rig(true);
const spark = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: RED, transparent: true, depthTest: false }));
spark.renderOrder = 9; body.add(spark);

const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
function frameAt(run, t) {
  const { runs, rate } = motions[S.round], F = runs[run], x = Math.min(Math.max(t * rate, 0), F.length - 1.001), i = Math.floor(x), a = F[i], b = F[i + 1];
  const f = {}; for (const k of ["head", "low", "top", "motors", "ant"]) f[k] = lerp(a[k], b[k], x - i);
  [f.gap, f.yaw] = lerp([a.gap, a.yaw], [b.gap, b.yaw], x - i);
  f.at = a.at; f.rod = a.rod; return f;
}
const duration = () => motions[S.round].runs.original.length / motions[S.round].rate - 0.02;

const FAR = [[720, -330, 340], [0, 0, 172], 1];
const view = () => (S.phase === "reveal" ? [R().view, [0, 0, 145], 0.16] : S.phase === "fix" ? [R().view.map((v) => v * 1.2), [0, 0, 150], 0.2] : FAR);
const S = { round: 0, score: 0, turn: 1, phase: "watch", run: "original", t: 0, scrub: false, fly: 0, flash: 0, shell: 1, armed: true, sound: null };
const R = () => ROUNDS[S.round];
const lift = () => (innerHeight > innerWidth ? (S.phase === "reveal" ? 1.75 : 1.65) : 1.15);

function go(phase) {
  S.phase = phase; document.body.dataset.phase = phase;
  S.run = phase === "fix" || phase === "use" ? "safeshell" : "original";
  if (phase !== "use") S.t = 0;
  S.armed = true;
  S.fly = 1; syncRun();
  $("#gap").hidden = phase === "watch" || phase === "use";
}
function syncRun() { $$("[data-run]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.run === S.run)); }
function round(i) {
  S.round = i; if (i === 0) S.score = 0;
  $("#move").textContent = `${i + 1}/${ROUNDS.length} · ${R().name}`;
  $("#part").textContent = `${R().answer === "head" ? "head" : "rod"} to shell`;
  go("watch");
}
$$("[data-guess]").forEach((b) => b.addEventListener("click", () => {
  S.sound ??= new (window.AudioContext || window.webkitAudioContext)();
  const right = b.dataset.guess === R().answer; S.score += right;
  $("#verdict").textContent = (right ? "Yes! " : "") + R().verdict;
  $("#why").textContent = R().why; $("#fixed").textContent = R().fixed ?? "";
  const next = $("#reveal-next"), last = S.round === ROUNDS.length - 1;
  next.dataset.to = R().hit === null ? "next" : "fix"; next.textContent = R().hit === null ? "Next move" : "Turn on SafeShell";
  $("#fix-next").textContent = last ? "See my score" : "Next move";
  go("reveal");
}));
$$("[data-to]").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.to === "again") return round(0);
  if (b.dataset.to !== "next") return go(b.dataset.to);
  if (S.round < ROUNDS.length - 1) return round(S.round + 1);
  $("#score").textContent = `You spotted ${S.score} of ${ROUNDS.length}`; go("use");
}));
$$("[data-run]").forEach((b) => b.addEventListener("click", () => { S.run = b.dataset.run; syncRun(); }));
controls.addEventListener("start", () => (S.fly = 0));

function knock() {
  const a = S.sound; if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = "triangle"; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.07);
  g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.13);
}

const chart = $("#chart"), c2 = chart.getContext("2d"), TOP = 14;
function drawChart() {
  const w = chart.clientWidth, h = chart.clientHeight, r = devicePixelRatio || 1;
  if (!w) return;
  if (chart.width !== Math.round(w * r)) { chart.width = Math.round(w * r); chart.height = Math.round(h * r); }
  c2.setTransform(r, 0, 0, r, 0, 0); c2.clearRect(0, 0, w, h);
  const y = (g) => h - 4 - (Math.min(Math.max(g, 0), TOP) / TOP) * (h - 10);
  c2.fillStyle = "#ff5a4d2e"; c2.fillRect(0, y(R().hit), w, h - y(R().hit));
  for (const [k, col] of [["original", RED], ["safeshell", TEAL]]) {
    c2.beginPath(); motions[S.round].runs[k].forEach((f, i) => c2.lineTo((i / motions[S.round].rate / duration()) * w, y(f.gap)));
    c2.strokeStyle = css(col); c2.globalAlpha = k === S.run ? 1 : 0.4; c2.lineWidth = k === S.run ? 2.5 : 1.5; c2.stroke();
  }
  c2.globalAlpha = 1; c2.fillStyle = "#fff"; c2.fillRect((S.t / duration()) * w - 1, 0, 2, h);
}
const seek = (e) => { const b = chart.getBoundingClientRect(); S.t = Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * duration(); };
chart.addEventListener("pointerdown", (e) => { S.scrub = true; chart.setPointerCapture(e.pointerId); seek(e); });
chart.addEventListener("pointermove", (e) => S.scrub && seek(e));
for (const n of ["pointerup", "pointercancel"]) chart.addEventListener(n, () => (S.scrub = false));

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // keep the robot above the card
  camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.13, innerWidth, innerHeight);
  if (S.fly === 0) S.fly = 1;
}
addEventListener("resize", resize);

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
function step(dt, draw = true) {
  let f = frameAt(S.run, S.t);
  const slow = S.phase === "reveal" ? (f.gap < 4 ? 0.12 : 0.45) : S.phase === "fix" ? 0.4 : 1;
  if (!S.scrub) { S.t += dt * slow; if (S.t >= duration()) S.t = 0; }
  f = frameAt(S.run, S.t);
  const see = S.phase === "reveal" || S.phase === "fix", g = f.gap;
  S.turn += ((see ? 0 : 1) - S.turn) * (1 - Math.exp(-dt * 4)); body.rotation.z = f.yaw * S.turn; // close up, the view stays with the body
  rig.pose(f, see);
  ghost.group.visible = S.phase === "fix" && S.run === "safeshell";
  if (ghost.group.visible) ghost.pose(frameAt("original", S.t));
  if (isHit(g) && S.armed) { S.armed = false; if (see) { S.flash = 1; knock(); } }
  if (g > (R().hit ?? 0) + 1.5) S.armed = true;
  S.flash = Math.max(0, S.flash - dt * 1.6);
  spark.visible = see && g < WATCH; spark.position.fromArray(f.at);
  spark.scale.setScalar(2.2 + 9 * S.flash); spark.material.opacity = 0.9 - 0.5 * S.flash; spark.material.color.setHex(colorOf(g));
  if (see) { $("#mm").textContent = `${Math.max(g, 0).toFixed(1)} mm`; $("#mm").style.color = css(colorOf(g)); }
  const [p, q, op] = view(), k = calm ? 1 : 1 - Math.exp(-dt * 3.2);
  S.shell += (op - S.shell) * k; MAT.shell.opacity = S.shell; MAT.shell.depthWrite = S.shell > 0.9;
  if (S.fly) {
    tgt.fromArray(q); pos.fromArray(p).sub(tgt).multiplyScalar(lift()).add(tgt);
    camera.position.lerp(pos, k); controls.target.lerp(tgt, k);
    if (camera.position.distanceTo(pos) < 0.5) S.fly = 0;
  }
  controls.update();
  if (S.phase === "fix") drawChart();
  if (draw) renderer.render(scene, camera);
}
window.demo = { S, ROUNDS, motions, step };
resize(); round(0); camera.position.set(...FAR[0]).multiplyScalar(lift()); controls.target.set(...FAR[1]);
let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min((now - last) / 1000, 0.05); last = now; step(dt); });
