import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { toCreasedNormals } from "./vendor/utils/BufferGeometryUtils.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const TEAL = 0x2fd6c3, AMBER = 0xffb03a, RED = 0xff5a4d, BLUE = 0x6fa8ff, WHITE = 0xf3efe6;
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
// The tour. Curves and shapes come from SafeShell itself (tools/export_explain.py).
const LESSONS = [
  { id: "measure", title: "1. Find the closest points", view: [70, 355, 205],
    text: "SafeShell wraps the head and the shell in simple shapes. At every step it finds the two points that are closest." },
  { id: "predict", title: "2. Predict the real motion", view: [70, 355, 205],
    text: "The command looks safe. But the head lags, then overshoots. SafeShell simulates the motors, so it sees the hit coming.",
    curves: [["Command", BLUE, "original", "commandGap"], ["SafeShell's prediction", AMBER, "original", "predictedGap"], ["Real robot", WHITE, "original", "robotGap"]] },
  { id: "room", title: "3. Faster needs more room", view: [-110, -350, 215],
    text: "A slow brush goes unnoticed, a fast one bonks. So the faster the head comes in, the earlier it must stop." },
  { id: "steer", title: "4. Steer early", view: [70, 355, 205],
    text: "SafeShell bends the path before the danger, then rejoins it. If no path is safe, it holds the last safe pose.",
    curves: [["Original command", RED, "original", "commandGap"], ["SafeShell's command", TEAL, "safeshell", "commandGap"], ["Real robot, protected", WHITE, "safeshell", "robotGap"]] },
];
const WAYS = {
  check: ["Does this move hit the shell? For tests and before you publish a move.", 'print(safeshell.check("headbanger_combo").report)'],
  protect: ["A recorded move is known in advance, so SafeShell reads ahead and corrects the whole path.", 'move = safeshell.protect("headbanger_combo")\nsafeshell.play(move, mini)'],
  guard: ["Live motion has no script, so SafeShell extrapolates the next moments, at every tick.", "safe = safeshell.guard(mini, rate_hz=60)\nsafe.set_target(head, antennas, body_yaw)"],
};
const css = (c) => "#" + c.toString(16).padStart(6, "0");
const isHit = (g) => S.run === "original" && g < (R().hit ?? -Infinity);
const colorOf = (g) => (isHit(g) ? RED : g < WATCH ? AMBER : TEAL);
const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); });

const [robot, gltf, explain, ...motions] = await Promise.all([json("data/robot.json"), new GLTFLoader().loadAsync("data/robot.glb"), json("data/explain.json"), ...ROUNDS.map((r) => json(`data/${r.id}.json`))])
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

// Tour objects: collision shapes, command ghost, closest-point line, cushion on the rim, command paths.
const shape = (tri, color, opacity) => {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, flatShading: true, transparent: true, opacity, depthWrite: false }));
};
const tour = { measure: new THREE.Group(), predict: new THREE.Group(), room: new THREE.Group(), steer: new THREE.Group() };
for (const g of Object.values(tour)) { g.visible = false; body.add(g); }
const HUES = [0x4fc3f7, 0x7e8cff, 0x4dd0b5, 0xb388ff, 0x64b5f6, 0x81c784, 0x9fa8da];
explain.hulls.shell.forEach((h, i) => tour.measure.add(shape(h, HUES[i], 0.3)));
const hullHead = still(new THREE.Group()); hullHead.add(shape(explain.hulls.head, AMBER, 0.35)); tour.measure.add(hullHead);
const stick = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1, 10), new THREE.MeshBasicMaterial({ color: WHITE, depthTest: false }));
const ends = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), new THREE.MeshBasicMaterial({ color: WHITE, depthTest: false })));
for (const m of [stick, ...ends]) { m.renderOrder = 10; tour.measure.add(m); }
const cmdHead = still(new THREE.Group()); tour.predict.add(cmdHead);
for (const k of ["light", "dark"]) mesh(`head_${k}`, new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.2, depthWrite: false }), cmdHead);
const rimCurve = new THREE.CatmullRomCurve3(explain.rim.map((p) => new THREE.Vector3(...p)));
const cushion = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.45, depthWrite: false }));
cushion.renderOrder = 8; tour.room.add(cushion);
const setHead = (o, m) => { o.matrix.copy(row12(m)); o.matrix.elements[14] += robot.headZ; o.matrixWorldNeedsUpdate = true; };
// Path of the back of the head, where Fear hits, as commanded.
const hitAt = (() => { const F = explain.fear.original, k = F.robotGap.indexOf(Math.min(...F.robotGap)); const m = row12(motions[4].runs.original[k].head); m.elements[14] += robot.headZ; return new THREE.Vector3(...F.onHead[k]).applyMatrix4(m.invert()); })();
const beads = {};
for (const [k, c] of [["original", RED], ["safeshell", TEAL]]) {
  const P = explain.fear[k].command.map((m) => { const M = row12(m); M.elements[14] += robot.headZ; return hitAt.clone().applyMatrix4(M); });
  const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 500, 0.9, 8), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, depthTest: false }));
  const bead = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), new THREE.MeshBasicMaterial({ color: c, depthTest: false }));
  line.renderOrder = 9; bead.renderOrder = 10; tour.steer.add(line, bead); beads[k] = { P, bead };
}
const needAt = (v) => { const { speed, mm } = explain.room, x = Math.min(v / (speed[1] - speed[0]), speed.length - 1.001), i = Math.floor(x); return mm[i] + (mm[i + 1] - mm[i]) * (x - i); };
let cushionR = -1;
function setCushion(r) { if (Math.abs(r - cushionR) < 0.05) return; cushionR = r; cushion.geometry.dispose(); cushion.geometry = new THREE.TubeGeometry(rimCurve, 60, Math.max(r, 0.3), 16); }
// Time in the original Headbang when the head, on its first way in, is `mm` from the shell.
function timeAtGap(mm) {
  const F = motions[1].runs.original, low = F.findIndex((f) => f.gap < 0);
  let i = low; while (i > 0 && F[i].gap < mm) i--;
  return (i + (F[i].gap - mm) / (F[i].gap - F[i + 1].gap)) / motions[1].rate;
}

const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
function frameAt(run, t) {
  const { runs, rate } = motions[S.round], F = runs[run], x = Math.min(Math.max(t * rate, 0), F.length - 1.001), i = Math.floor(x), a = F[i], b = F[i + 1];
  const f = {}; for (const k of ["head", "low", "top", "motors", "ant"]) f[k] = lerp(a[k], b[k], x - i);
  [f.gap, f.yaw] = lerp([a.gap, a.yaw], [b.gap, b.yaw], x - i);
  f.at = a.at; f.rod = a.rod; return f;
}
const duration = () => motions[S.round].runs.original.length / motions[S.round].rate - 0.02;

const FAR = [[720, -330, 340], [0, 0, 172], 1];
const view = () => (S.phase === "reveal" ? [R().view, [0, 0, 145], 0.16] : S.phase === "learn" ? [L().view.map((v) => v * 1.12), [0, 0, 150], L().id === "measure" ? 0.05 : 0.2] : S.phase === "fix" ? [R().view.map((v) => v * 1.2), [0, 0, 150], 0.2] : FAR);
const S = { lesson: 0, room: 0, round: 0, score: 0, turn: 1, phase: "watch", run: "original", t: 0, scrub: false, fly: 0, flash: 0, shell: 1, armed: true, sound: null };
const R = () => ROUNDS[S.round], L = () => LESSONS[S.lesson];
const lift = () => (innerHeight > innerWidth ? (S.phase === "reveal" ? 1.75 : 1.65) : 1.15);

function go(phase) {
  S.phase = phase; document.body.dataset.phase = phase;
  S.run = ["fix", "score", "use"].includes(phase) ? "safeshell" : "original";
  if (phase !== "score" && phase !== "use") S.t = 0;
  S.armed = true;
  S.fly = 1; syncRun();
  $("#gap").hidden = !["reveal", "fix", "learn"].includes(phase);
}
function syncRun() { $$("[data-run]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.run === S.run)); }
function round(i) {
  S.round = i; if (i === 0) S.score = 0;
  $("#move").textContent = `${i + 1}/${ROUNDS.length} · ${R().name}`;
  $("#part").textContent = `${R().answer === "head" ? "head" : "rod"} to shell`;
  go("watch");
}
function lesson(i) {
  S.lesson = i; S.round = L().id === "room" ? 1 : 4;
  $("#move").textContent = `How it works · ${i + 1}/${LESSONS.length}`; $("#part").textContent = L().id === "room" ? "room needed" : "head to shell";
  $("#learn-title").textContent = L().title; $("#learn-text").textContent = L().text;
  $("#legend").replaceChildren(...(L().curves ?? []).map(([n, c]) => { const li = document.createElement("li"); li.textContent = n; li.style.setProperty("--c", css(c)); return li; }));
  $("#legend").hidden = $("#learn-chart").hidden = !L().curves; $("#speed-row").hidden = L().id !== "room";
  $("#learn-next").textContent = i === LESSONS.length - 1 ? "Use it in your app" : "Next";
  go("learn"); if (L().id === "steer") S.run = "safeshell";
}
$("#learn-back").addEventListener("click", () => (S.lesson ? lesson(S.lesson - 1) : go("score")));
$("#learn-next").addEventListener("click", () => (S.lesson < LESSONS.length - 1 ? lesson(S.lesson + 1) : go("use")));
function way(k) {
  $$("[data-way]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.way === k));
  $("#way-text").textContent = WAYS[k][0]; $("#way-code").textContent = `pip install reachy-mini-safeshell\n\nimport reachy_mini_safeshell as safeshell\n${WAYS[k][1]}`;
}
$$("[data-way]").forEach((b) => b.addEventListener("click", () => way(b.dataset.way))); way("guard");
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
  if (b.dataset.to === "learn") return lesson(0);
  if (b.dataset.to !== "next") return go(b.dataset.to);
  if (S.round < ROUNDS.length - 1) return round(S.round + 1);
  $("#score").textContent = `You spotted ${S.score} of ${ROUNDS.length}`; go("score");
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

const TOP = 14; // mm, top of the charts
// curves: [colour, gaps, highlighted]; danger: height of the red band
function drawChart(el, curves, danger) {
  const w = el.clientWidth, h = el.clientHeight, r = devicePixelRatio || 1, c = el.getContext("2d");
  if (!w) return;
  if (el.width !== Math.round(w * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); }
  c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
  const y = (g) => h - 4 - (Math.min(Math.max(g, 0), TOP) / TOP) * (h - 10);
  c.fillStyle = "#ff5a4d2e"; c.fillRect(0, y(danger), w, h - y(danger));
  for (const [col, G, on] of curves) {
    c.beginPath(); G.forEach((g, i) => c.lineTo((i / motions[S.round].rate / duration()) * w, y(g)));
    c.strokeStyle = css(col); c.globalAlpha = on ? 1 : 0.4; c.lineWidth = on ? 2.5 : 1.5; c.stroke();
  }
  c.globalAlpha = 1; c.fillStyle = "#fff"; c.fillRect((S.t / duration()) * w - 1, 0, 2, h);
}
for (const el of [$("#chart"), $("#learn-chart")]) {
  const seek = (e) => { const b = el.getBoundingClientRect(); S.t = Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * duration(); };
  el.addEventListener("pointerdown", (e) => { S.scrub = true; el.setPointerCapture(e.pointerId); seek(e); });
  el.addEventListener("pointermove", (e) => S.scrub && seek(e));
  for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, () => (S.scrub = false));
}

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // keep the robot above the card
  camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.13, innerWidth, innerHeight);
  if (S.fly === 0) S.fly = 1;
}
addEventListener("resize", resize);

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function teach(id, f) {
  const i = Math.min(Math.round(S.t * motions[S.round].rate), motions[S.round].runs.original.length - 1);
  if (id === "measure") {
    setHead(hullHead, f.head);
    va.fromArray(explain.fear.original.onHead[i]); vb.fromArray(motions[4].runs.original[i].at);
    ends[0].position.copy(va); ends[1].position.copy(vb);
    stick.position.copy(va).add(vb).multiplyScalar(0.5); stick.scale.y = Math.max(va.distanceTo(vb), 0.1);
    stick.quaternion.setFromUnitVectors(X, vb.clone().sub(va).normalize());
  }
  if (id === "predict") setHead(cmdHead, explain.fear.original.command[i]);
  if (id === "steer") for (const k in beads) beads[k].bead.position.copy(beads[k].P[i]);
}
const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
function step(dt, draw = true) {
  let f = frameAt(S.run, S.t);
  const slow = S.phase === "reveal" ? (f.gap < 4 ? 0.12 : 0.45) : S.phase === "learn" ? (f.gap < 6 ? 0.15 : 0.4) : S.phase === "fix" ? 0.4 : 1;
  if (!S.scrub) { S.t += dt * slow; if (S.t >= duration()) S.t = 0; }
  const learn = S.phase === "learn" && L().id;
  if (learn === "room") { const v = +$("#speed").value; S.room += (needAt(v) - S.room) * (calm ? 1 : 1 - Math.exp(-dt * 8)); S.t = timeAtGap(S.room); setCushion(S.room); $("#speed-out").textContent = `${v} mm/s`; }
  f = frameAt(S.run, S.t);
  const see = S.phase === "reveal" || S.phase === "fix" || !!learn, g = f.gap;
  for (const k in tour) tour[k].visible = k === learn;
  if (learn && learn !== "room") teach(learn, f);
  S.turn += ((see ? 0 : 1) - S.turn) * (1 - Math.exp(-dt * 4)); body.rotation.z = f.yaw * S.turn; // close up, the view stays with the body
  rig.pose(f, see);
  ghost.group.visible = S.phase === "fix" && S.run === "safeshell";
  if (ghost.group.visible) ghost.pose(frameAt("original", S.t));
  if (isHit(g) && S.armed) { S.armed = false; if (see && learn !== "room") { S.flash = 1; knock(); } }
  if (g > (R().hit ?? 0) + 1.5) S.armed = true;
  S.flash = Math.max(0, S.flash - dt * 1.6);
  spark.visible = see && g < WATCH && learn !== "measure" && learn !== "room"; spark.position.fromArray(f.at);
  spark.scale.setScalar(2.2 + 9 * S.flash); spark.material.opacity = 0.9 - 0.5 * S.flash; spark.material.color.setHex(colorOf(g));
  if (see) { $("#mm").textContent = `${Math.max(g, 0).toFixed(1)} mm`; $("#mm").style.color = css(learn === "room" ? AMBER : colorOf(g)); }
  const [p, q, op] = view(), k = calm ? 1 : 1 - Math.exp(-dt * 3.2);
  S.shell += (op - S.shell) * k; MAT.shell.opacity = S.shell; MAT.shell.depthWrite = S.shell > 0.9;
  if (S.fly) {
    tgt.fromArray(q); pos.fromArray(p).sub(tgt).multiplyScalar(lift()).add(tgt);
    camera.position.lerp(pos, k); controls.target.lerp(tgt, k);
    if (camera.position.distanceTo(pos) < 0.5) S.fly = 0;
  }
  controls.update();
  if (S.phase === "fix") drawChart($("#chart"), [["original", RED], ["safeshell", TEAL]].map(([k, c]) => [c, motions[S.round].runs[k].map((x) => x.gap), k === S.run]), R().hit);
  if (S.phase === "learn" && L().curves) drawChart($("#learn-chart"), L().curves.map(([, c, run, key]) => [c, explain.fear[run][key], true]), R().hit);
  if (draw) renderer.render(scene, camera);
}
window.demo = { S, ROUNDS, motions, step, LESSONS };
resize(); round(0); if (location.hash === "#how") lesson(0); camera.position.set(...FAR[0]).multiplyScalar(lift()); controls.target.set(...FAR[1]);
let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min((now - last) / 1000, 0.05); last = now; step(dt); });
