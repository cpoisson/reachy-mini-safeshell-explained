import { AMBER, BLUE, MAT, RED, TEAL, THREE, WHITE, body, camera, cmdHead, controls, cushion, explain, fear, ghost, headbang, lonely,
  joinClosest, model, renderer, rig, scene, setCushion, setHead, sim, spark, sway, waiting } from "./robot.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const css = (c) => "#" + c.toString(16).padStart(6, "0");
const RATE = 50, WATCH = 4; // frames per second; mm under which a gap turns amber

const SIDE = [70, 355, 205], BACK = [-110, -350, 215], FRONT = [360, 50, 185], FAR = [720, -330, 340];
const bal = sim.balance, HB = bal.headbang.levels, guard = sim.modes.guard;
const LEVELS = [["No filter", "All the energy, and it hits."], ["SafeShell", "The hit is gone, and most of the dance stays."],
  ["+5 mm of margin", "More room, a little less dance."], ["+10 mm of margin", "More room, less dance."], ["+20 mm of margin", "Plenty of room. Hardly a dance."]];
const move = (label, d, hit, view, title, text, cleared) => ({ label, kind: "move", real: true, frames: d.runs, part: d.part, hit, view, title, text, cleared });

// One idea per screen. A tab overrides its screen's fields. hit: gap [mm] under which an unfiltered run knocks.
const SCREENS = [
  { ch: "The moves", filter: true, tabs: [
    move("Sway", sway, 2, FRONT, "The rods hit the rim", "The head is far from the shell. The rods that carry it are not.", "The rods clear the rim"),
    move("Headbang", headbang, 2, BACK, "The back of the head hits", "Each bang throws the head into the rim.", "It bangs without the bonk"),
    move("Lonely", lonely, 0.5, [360, 40, 190], "The right cheek hits", "The head turns left, and the bottom of its cheek touches the rim.", "The cheek clears the rim"),
    move("Fear", fear, 2.3, SIDE, "The head goes too far", "The command stays clear of the shell. The head overshoots it.", "The head stops in time"),
  ] },
  { ch: "Safe or expressive?", title: "Safe is easy if you stop dancing", kind: "balance", hit: 0, tabs: [
    { label: "Headbang", id: "headbang", part: "head", view: BACK }, { label: "Sway", id: "sway", part: "rods", view: FRONT }] },
  { ch: "Principles", part: "head", title: "1. A gentle touch is fine, a bonk is not", tabs: [
    { label: "Resting", kind: "rest", real: true, view: SIDE, text: "Waiting rests on the shell, slowly. A fixed margin (red) pushes the head up. Today SafeShell allows this for the rods and four resting moves; the goal is any slow move." },
    { label: "Speed", kind: "room", view: BACK, text: "Speed makes the bonk. So the faster the head comes in, the earlier it must stop." }] },
  { ch: "Principles", kind: "nod", view: FRONT, part: "head", title: "2. Change as little as possible",
    text: `Nod is already safe, so it comes out untouched, like ${sim.library.unchanged} of Pollen's ${sim.library.moves} moves. When SafeShell must correct, it gives up height and tilt before sway and turn.` },
  { ch: "Principles", kind: "predict", real: true, view: SIDE, part: "head", hit: 2.3, title: "3. Judge the robot, not the command",
    text: "In Fear, the command looks safe, but the head lags, then overshoots. SafeShell simulates the motors and sees the hit coming.",
    curves: [["Command", BLUE, explain.fear.original.commandGap], ["Prediction", AMBER, explain.fear.original.predictedGap], ["Real robot", WHITE, explain.fear.original.robotGap]] },
  { ch: "Principles", kind: "rods", real: true, view: FRONT, part: "rods", hit: 2, title: "4. Protect the whole mechanism",
    text: "In the Sway, the head keeps more than 1.5 cm of room. Watching the head alone would miss the hit." },
  { ch: "Principles", kind: "hold", view: FAR, title: "5. In doubt, hold",
    text: "If no correction is safe, SafeShell holds the last pose it accepted instead of sending the unsafe one.",
    diagram: [["Safe?", "send it"], ["Fixable?", "adjust it"], ["Neither?", "hold", true]] },
  { ch: "Collision model", kind: "model", real: true, tabs: [
    { label: "Head", part: "head", view: BACK, title: "What SafeShell sees: the head", text: "One convex shape for the head, seven for the shell. SafeShell measures the gap between their two closest points." },
    { label: "Rods", part: "rods", view: FRONT, title: "What SafeShell sees: the rods", text: "Six rods pass through the opening. SafeShell measures the gap between each rod and the rim." }] },
  { ch: "Ahead or live?", kind: "mode", view: BACK, part: "head", hit: 0, tabs: [
    { label: "Check", mode: "check", title: "Check: while you create", text: "It finds the risky moments of a move, and changes nothing.",
      code: 'safeshell.check("headbanger_combo").report' },
    { label: "Protect", mode: "protect", title: "Protect: before you play", text: "The whole move is known, so SafeShell reads ahead. Best for dances, emotions and moves you publish.",
      code: 'move = safeshell.protect("headbanger_combo")\nsafeshell.play(move, mini)' },
    { label: "Guard", mode: "guard", title: "Guard: live", text: "The future is unknown, so SafeShell guesses it at every tick, and gives up a little more motion. Best for tracking and teleoperation.",
      code: "safe = safeshell.guard(mini, rate_hz=60)\nsafe.set_target(head, antennas, body_yaw)" }] },
  { ch: "Where to filter?", kind: "where", view: FAR, tabs: [
    { label: "App", title: "In the app: available today", chain: [["App"], ["SafeShell", "", true], ["Daemon", "adds tracking"], ["Motors"]],
      pros: ["Works now, with no daemon change", "Can read a whole move ahead"], cons: ["Protects one app only", "Misses what the daemon adds"] },
    { label: "Daemon", title: "In the daemon: prototype, on hold", chain: [["App"], ["Daemon", "adds tracking"], ["SafeShell", "", true], ["Motors"]],
      pros: ["Protects the head poses of every app", "Sees the final pose, tracking included"], cons: ["Too slow today: up to 20.7 ms in a test, for a 20 ms loop", "More integration work required"] }] },
  { ch: "Try it", kind: "next", view: FAR, title: "Try it, and what's next", code: "pip install reachy-mini-safeshell", more: `
    <h3>Limits</h3><ul><li>Tuned on one robot. Slight touches can remain, to keep moves alive.</li><li>Check looks at the head, not the rods.</li><li>A slow head is still kept a few millimetres away, except in four resting moves.</li></ul>
    <h3>Next steps</h3><ul><li>Let speed alone decide, so any move can touch gently.</li><li>Remove the last touches without losing expression.</li><li>Make the filter faster on the robot, then return to the daemon with Pollen.</li><li>Try it on more Reachy Minis.</li></ul>
    <p class="fine">The moves and Fear's curves were recorded on one real Reachy Mini, protected by development versions of SafeShell. The other scenes are simulated with SafeShell ${sim.version}. Community project, not affiliated with or endorsed by Pollen Robotics. Robot model © Pollen Robotics, CC BY-NC-SA.</p>` },
];
const CHAPTERS = [...new Set(SCREENS.map((s) => s.ch))];

const S = { i: 0, tab: 0, on: false, inside: false, level: 1, t: 0, room: 0, scrub: false, fly: 1, flash: 0, shell: 1, turn: 1, armed: true, sound: null };
const cur = () => { const s = SCREENS[S.i]; return s.tabs ? { ...s, ...s.tabs[S.tab] } : s; };

// Frames to play, the original as a ghost, whether this run may knock, and the curves under it.
function playing() {
  const c = cur();
  switch (c.kind) {
    case "move": return { main: c.frames[S.on ? "safeshell" : "original"], ghost: S.on && S.inside && c.frames.original, raw: !S.on,
      curves: [["Original", RED, c.frames.original.map((f) => f.gap), !S.on], ["SafeShell", TEAL, c.frames.safeshell.map((f) => f.gap), S.on]] };
    case "balance": { const L = bal[c.id].levels; return { main: L[S.level].frames, ghost: S.level > 0 && L[0].frames, raw: S.level === 0 }; }
    case "model": return { main: (c.part === "head" ? headbang : sway).runs.original };
    case "rest": { const z = (k) => waiting.runs[k].map((f) => f.head[11]);
      return { main: waiting.runs.safeshell, ghost: waiting.runs.fixed, range: [-48, -24], curves: [["Original height", WHITE, z("original"), false], ["Fixed margin", RED, z("fixed")], ["SafeShell", TEAL, z("safeshell")]] }; }
    case "room": return { main: headbang.runs.original };
    case "nod": return { main: sim.nod.frames };
    case "predict": return { main: fear.runs.original, raw: true, curves: c.curves };
    case "rods": return { main: sway.runs.original, raw: true, curves: [["Rods to shell", WHITE, sway.runs.original.map((f) => f.gap)]] };
    case "mode": {
      if (c.mode === "check") return { main: HB[0].frames, raw: true, curves: [["Head to shell, as commanded", WHITE, sim.modes.original.command]] };
      const g = c.mode === "guard";
      return { main: g ? guard.frames : HB[1].frames, ghost: HB[0].frames, range: [-32, 32],
        curves: [["Original tilt", RED, sim.modes.original.pitch, false], [g ? "Guard" : "Protect", TEAL, sim.modes[c.mode].pitch]] };
    }
    default: return { main: HB[1].frames };
  }
}
let P = null;

function gauges(rows) {
  $("#gauges").hidden = !rows;
  if (rows) $("#gauges").innerHTML = rows.map(([n, v, pct, c]) => `<dt>${n}</dt><div class="bar" style="--c:${css(c)}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div><dd>${v}</dd>`).join("");
}
const kept = (x) => [["Amplitude", `${x.amplitude} %`, x.amplitude, TEAL], ["Speed", `${x.speed} %`, x.speed, TEAL]];

// Rebuild the card from the state.
function draw() {
  const c = cur(); P = playing();
  $("#title").textContent = c.kind === "move" && S.on ? c.cleared : c.title;
  $("#source").textContent = c.kind === "model" ? "Model computed on a recorded move" : c.real ? "Recorded on a real robot" : "Simulated with SafeShell"; $("#source").hidden = !c.part;
  $("#text").textContent = c.kind === "balance" ? LEVELS[S.level][1] : c.kind === "move" && S.on ? "SafeShell reshapes the path. The timing stays the same." : c.text ?? "";
  $("#text").hidden = !$("#text").textContent;
  $$("#tabs button").forEach((b, i) => b.setAttribute("aria-pressed", i === S.tab));
  $$("#chapters button").forEach((b) => (b.textContent === c.ch ? (b.setAttribute("aria-current", "true"), b.parentElement.scrollTo({ left: b.offsetLeft - 8 })) : b.removeAttribute("aria-current")));
  $("#switches").hidden = !c.filter;
  $$("[data-on]").forEach((b) => b.setAttribute("aria-pressed", !!+b.dataset.on === S.on));
  $$("[data-inside]").forEach((b) => b.setAttribute("aria-pressed", !!+b.dataset.inside === S.inside));
  $("#speed-row").hidden = c.kind !== "room"; $("#level-row").hidden = c.kind !== "balance";
  $("#level-out").textContent = LEVELS[S.level][0];
  if (c.kind === "balance") { const L = bal[c.id].levels[S.level]; gauges([["Room", L.gap > 0 ? `${L.gap.toFixed(1)} mm` : "hits", 5 * L.gap, L.gap > 0 ? TEAL : RED], ...kept(L)]); }
  else gauges(c.kind === "nod" ? kept({ amplitude: 100, speed: 100 }) : c.kind === "mode" && c.mode !== "check" ? kept(sim.modes[c.mode]) : null);
  $("#legend").hidden = $("#chart").hidden = !P.curves;
  $("#legend").replaceChildren(...(P.curves ?? []).map(([n, col]) => { const li = document.createElement("li"); li.textContent = n; li.style.setProperty("--c", css(col)); return li; }));
  const d = c.chain ?? c.diagram;
  $("#diagram").hidden = !d;
  if (d) $("#diagram").innerHTML = d.map(([a, b, on]) => `<div class="${on ? "on" : ""}">${a}${b ? `<small>${b}</small>` : ""}</div>`).join("<b>→</b>");
  $("#pre").hidden = !c.code; $("#code").textContent = c.code ?? "";
  const list = (k, items) => `<ul class="${k}">${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  $("#more").innerHTML = c.pros ? `<div class="sides">${list("pros", c.pros)}${list("cons", c.cons)}</div>` : c.more ?? "";
  $("#gap").hidden = !c.part || c.kind === "balance" || (c.kind === "move" && !S.inside);
  $("#part").textContent = c.kind === "room" ? "room needed" : `${c.part === "head" ? "head" : "rod"} to shell`;
  $("#back").hidden = S.i === 0;
  const next = SCREENS[S.i + 1];
  $("#next").textContent = !next ? "Get SafeShell ↗" : next.ch === SCREENS[S.i].ch ? "Next →" : `Next: ${next.ch} →`;
  $("#count").textContent = `${S.i + 1} / ${SCREENS.length}`;
  resize();
}
function show(i, tab = 0) {
  Object.assign(S, { i, tab, t: 0, on: false, inside: SCREENS[i].filter ? false : true, armed: true, fly: 1 });
  $("#tabs").hidden = !SCREENS[i].tabs;
  $("#tabs").replaceChildren(...(SCREENS[i].tabs ?? []).map((t, k) => { const b = document.createElement("button"); b.textContent = t.label; b.onclick = () => { wake(); show(i, k); }; return b; }));
  draw(); $("main").scrollTop = 0;
  history.replaceState(null, "", i ? `#${CHAPTERS.indexOf(SCREENS[i].ch) + 1}` : location.pathname);
}
const wake = () => (S.sound ??= new (window.AudioContext || window.webkitAudioContext)());
$("#chapters").replaceChildren(...CHAPTERS.map((ch) => { const b = document.createElement("button"); b.textContent = ch; b.onclick = () => show(SCREENS.findIndex((s) => s.ch === ch)); return b; }));
$("#back").onclick = () => show(S.i - 1);
$("#next").onclick = () => { wake(); S.i < SCREENS.length - 1 ? show(S.i + 1) : window.open("https://github.com/cpoisson/reachy-mini-safeshell", "_blank", "noopener"); };
$$("[data-on]").forEach((b) => (b.onclick = () => { wake(); S.on = !!+b.dataset.on; draw(); }));
$$("[data-inside]").forEach((b) => (b.onclick = () => { wake(); S.inside = !!+b.dataset.inside; S.fly = 1; draw(); }));
$("#level").oninput = (e) => { S.level = +e.target.value; draw(); };
controls.addEventListener("start", () => (S.fly = 0));

function knock() {
  const a = S.sound; if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = "triangle"; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.07);
  g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.13);
}

const chart = $("#chart"), duration = () => (P.main.length - 1) / RATE - 0.001;
function drawChart() {
  const w = chart.clientWidth, h = chart.clientHeight, r = devicePixelRatio || 1, c = chart.getContext("2d");
  if (!w) return;
  if (chart.width !== Math.round(w * r)) { chart.width = Math.round(w * r); chart.height = Math.round(h * r); }
  c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
  const [lo, hi] = P.range ?? [0, 14], y = (g) => h - 4 - ((Math.min(Math.max(g, lo), hi) - lo) / (hi - lo)) * (h - 10);
  if (!P.range) { const d = y(Math.max(cur().hit, 1)); c.fillStyle = "#ff5a4d38"; c.fillRect(0, d, w, h - d); }
  for (const [, col, G, strong = true] of P.curves) {
    c.beginPath(); G.forEach((g, i) => c.lineTo((i / RATE / duration()) * w, y(g)));
    c.strokeStyle = css(col); c.globalAlpha = strong ? 1 : 0.55; c.lineWidth = strong ? 2.5 : 1.5; c.stroke();
  }
  c.globalAlpha = 1; c.fillStyle = "#fff"; c.fillRect((S.t / duration()) * w - 1, 0, 2, h);
}
const seek = (e) => { const b = chart.getBoundingClientRect(); S.t = Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * duration(); };
chart.addEventListener("pointerdown", (e) => { S.scrub = true; chart.setPointerCapture(e.pointerId); seek(e); });
chart.addEventListener("pointermove", (e) => S.scrub && seek(e));
for (const n of ["pointerup", "pointercancel"]) chart.addEventListener(n, () => (S.scrub = false));

const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
function frameAt(F, t) {
  const x = Math.min(Math.max(t * RATE, 0), F.length - 1.001), i = Math.floor(x), a = F[i], b = F[i + 1], f = { at: a.at, rod: a.rod };
  for (const k of ["head", "low", "top", "motors", "ant"]) f[k] = lerp(a[k], b[k], x - i);
  [f.gap, f.yaw] = lerp([a.gap, a.yaw], [b.gap, b.yaw], x - i);
  return f;
}
function roomAt(v) { const { speed, mm } = explain.room, x = Math.min(v / (speed[1] - speed[0]), speed.length - 1.001), i = Math.floor(x); return mm[i] + (mm[i + 1] - mm[i]) * (x - i); }
// When the recorded Headbang, on its first way in, is `mm` from the shell.
function timeAtGap(mm) {
  const F = headbang.runs.original; let i = F.findIndex((f) => f.gap < 0);
  while (i > 0 && F[i].gap < mm) i--;
  return (i + (F[i].gap - mm) / (F[i].gap - F[i + 1].gap)) / RATE;
}

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // The robot is centred in what the card leaves free: beside it on a wide screen, above it otherwise.
  const m = $("main"), wide = innerWidth >= 900;
  S.card = wide ? 0 : m.offsetHeight / innerHeight;
  camera.setViewOffset(innerWidth, innerHeight, wide ? (innerWidth - m.offsetLeft) / 2 : 0, wide ? -20 : innerHeight * Math.max(0, S.card / 2 - 0.03), innerWidth, innerHeight);
  S.fly = 1;
}
addEventListener("resize", resize);

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, pos = new THREE.Vector3(), tgt = new THREE.Vector3();
function step(dt, render = true) {
  const c = cur(), see = !!c.part && S.inside, k = calm ? 1 : 1 - Math.exp(-dt * 3.2);
  let f = frameAt(P.main, S.t);
  if (c.kind === "room") {
    const v = +$("#speed").value; S.room += (roomAt(v) - S.room) * (calm ? 1 : 1 - Math.exp(-dt * 8));
    S.t = timeAtGap(S.room); setCushion(S.room); $("#speed-out").textContent = `${v} mm/s`;
  } else if (!S.scrub) {
    S.t += dt * (!see ? 1 : c.kind === "rest" ? 1 : c.kind === "balance" || c.kind === "nod" ? 0.6 : f.gap < WATCH ? 0.13 : 0.45);
    if (S.t >= duration()) { S.t = 0; if (c.kind === "move" && !S.inside) { S.inside = true; S.fly = 1; draw(); } } // full speed once, then inside
  }
  f = frameAt(P.main, S.t);
  const hit = P.raw && f.gap < c.hit, colour = hit ? RED : f.gap < WATCH ? AMBER : TEAL;
  S.turn += ((see ? 0 : 1) - S.turn) * k; body.rotation.z = f.yaw * S.turn; // close up, the view stays with the body
  rig.pose(f, see && f.gap < 7 ? colour : null);
  ghost.group.visible = !!P.ghost; if (P.ghost) ghost.pose(frameAt(P.ghost, S.t));
  cushion.visible = c.kind === "room"; cmdHead.visible = c.kind === "predict";
  if (cmdHead.visible) setHead(cmdHead, explain.fear.original.command[Math.min(Math.round(S.t * RATE), explain.fear.original.command.length - 1)]);
  const seen = c.kind === "model"; model.group.visible = seen; model.shell.visible = model.head.visible = c.part === "head"; model.rim.visible = c.part === "rods";
  if (seen) { setHead(model.head, f.head); joinClosest(f, c.part === "head" ? explain.model.onHead[Math.round(S.t * RATE)] : null); }
  if (hit && S.armed) { S.armed = false; S.flash = 1; knock(); }
  if (f.gap > (c.hit ?? 0) + 1.5) S.armed = true;
  S.flash = Math.max(0, S.flash - dt * 1.6);
  spark.visible = see && f.gap < WATCH && c.kind !== "room" && !seen; spark.position.fromArray(f.at);
  spark.scale.setScalar(2.2 + 9 * S.flash); spark.material.opacity = 0.9 - 0.5 * S.flash; spark.material.color.setHex(colour);
  $("#mm").textContent = `${Math.max(f.gap, 0).toFixed(1)} mm`; $("#mm").style.color = css(c.kind === "room" ? AMBER : colour);
  S.shell += ((seen && c.part === "head" ? 0.04 : see ? 0.18 : 1) - S.shell) * k; MAT.shell.opacity = S.shell; MAT.shell.depthWrite = S.shell > 0.9;
  if (S.fly) {
    // Back off so that the robot, about 1.6 card-free screens tall when close, stays in the free area.
    const free = 1 - S.card, tall = innerHeight > innerWidth, zoom = see ? Math.max(tall ? 1.75 : 1.25, 0.72 / free) : Math.max(tall ? 1.6 : 1.05, 0.72 / free);
    tgt.set(0, 0, see ? 150 : 172); pos.fromArray(see ? c.view : FAR).sub(tgt).multiplyScalar(zoom).add(tgt);
    camera.position.lerp(pos, k); controls.target.lerp(tgt, k);
    if (camera.position.distanceTo(pos) < 0.5) S.fly = 0;
  }
  controls.update();
  if (P.curves) drawChart();
  if (render) renderer.render(scene, camera);
}
const start = CHAPTERS[+location.hash.slice(1) - 1];
show(start ? SCREENS.findIndex((s) => s.ch === start) : 0);
camera.position.set(...FAR).multiplyScalar(1.4); controls.target.set(0, 0, 172);
window.demo = { S, SCREENS, show, step, playing };
let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min((now - last) / 1000, 0.05); last = now; step(dt); });
