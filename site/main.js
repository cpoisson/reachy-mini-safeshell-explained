import { AMBER, BLUE, MAT, RED, TEAL, THREE, WHITE, body, camera, cmdHead, controls, cushion, explain, fear, ghost, headbang, lonely,
  joinClosest, model, renderer, rig, ring, scene, setCushion, setHead, sim, spark, sway } from "./robot.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const css = (c) => "#" + c.toString(16).padStart(6, "0");
const RATE = 50, WATCH = 4; // frames per second; mm under which a gap turns amber

const SIDE = [70, 355, 205], BACK = [-110, -350, 215], FRONT = [360, 50, 185], FAR = [720, -330, 340];
const bal = sim.balance, HB = bal.headbang.levels, guard = sim.modes.guard;
const LEVELS = [["No filter", "The robot keeps all the motion, but the head or the rods hit the shell."], ["SafeShell", "The robot does not hit the shell. It keeps most of the motion."],
  ["+5 mm of margin", "The gap is larger. The robot moves a little less."], ["+10 mm of margin", "The gap is larger. The robot moves less."], ["+20 mm of margin", "The gap is very large. The robot almost does not dance."]];
const move = (label, d, hit, view, title, text, cleared) => ({ label, kind: "move", real: true, frames: d.runs, part: d.part, hit, view, title, text, cleared });

// One idea per screen. A tab overrides its screen's fields. hit: gap [mm] under which an unfiltered run knocks.
// The prompt of docs/integrate-prompt.md in the SafeShell repository, without its line breaks.
const PROMPT = `Add reachy-mini-safeshell to this Reachy Mini app so the robot's head and rods stop hitting its body shell. Read https://raw.githubusercontent.com/cpoisson/reachy-mini-safeshell/main/README.md, then https://raw.githubusercontent.com/cpoisson/reachy-mini-safeshell/main/docs/integration.md, and follow them.

Everything else must stay as it is: which moves play and when, their timing, sounds, antennas, face tracking, speech wobble and the control loop's rate. Do not change the app's reachy_mini version.

Test it without the robot. Then tell me what you changed, which of the app's moves hit the shell before and after, and which motions SafeShell does not cover. Do not move the robot: I will run that test.`;
const SCREENS = [
  { ch: "The moves", filter: true, tabs: [
    move("Sway", sway, 2, FRONT, "The rods hit the rim", "The head is far from the shell. The rods that hold the head are too near.", "The rods do not hit the rim"),
    move("Headbang", headbang, 2, BACK, "The back of the head hits", "The head moves back quickly and hits the rim.", "The head does not hit the rim"),
    move("Lonely", lonely, 0.5, [360, 40, 190], "The right cheek hits", "The head turns left. The bottom of the right cheek hits the rim.", "The cheek does not hit the rim"),
    move("Fear", fear, 2.3, SIDE, "The head goes too far", "The commanded position is safe. The head moves past this position.", "The head stops before the shell"),
  ] },
  { ch: "Safe or expressive?", title: "A robot that does not dance is safe", kind: "balance", hit: 0, tabs: [
    { label: "Headbang", id: "headbang", part: "head", view: BACK }, { label: "Sway", id: "sway", part: "rods", view: FRONT }] },
  { ch: "Principles", kind: "room", view: BACK, part: "head", title: "1. A slow touch is permitted, a hit is not",
    text: "In the last 6 mm, a head that moves at 20 mm/s or less can touch the shell. A faster head must keep a gap, and more speed needs a larger gap." },
  { ch: "Principles", kind: "nod", view: FRONT, part: "head", title: "2. Change as little as possible",
    text: `SafeShell does not change Nod, which is one of ${sim.library.unchanged} safe moves in the ${sim.library.moves} from Pollen. In other moves, it decreases height and tilt before sway and turn.` },
  { ch: "Principles", kind: "predict", real: true, view: SIDE, part: "head", hit: 2.3, title: "3. Examine the robot, not only the command",
    text: "In Fear, the command is safe, but the head moves late and then goes too far. SafeShell simulates the motors to find the hit before it occurs.",
    curves: [["Command", BLUE, explain.fear.original.commandGap], ["Prediction", AMBER, explain.fear.original.predictedGap], ["Real robot", WHITE, explain.fear.original.robotGap]] },
  { ch: "Principles", kind: "rods", real: true, view: FRONT, part: "rods", hit: 2, title: "4. Examine the head and the rods",
    text: "In the original Sway, the rods hit the rim, but the head stays 1.6 cm from the shell. Thus, SafeShell measures the two gaps." },
  { ch: "Principles", kind: "hold", view: FAR, title: "5. If no pose is safe, do not move",
    text: "If SafeShell cannot find a safe pose, it does not send the new pose. The robot stays in the last accepted pose.",
    diagram: [["Safe?", "send"], ["Not safe?", "adjust"], ["No safe pose?", "stay", true]] },
  { ch: "Collision model", kind: "model", real: true, tabs: [
    { label: "Head", part: "head", view: BACK, title: "The model of the head", text: "The model has one convex shape for the head and seven for the shell. SafeShell measures the smallest gap between them." },
    { label: "Rods", part: "rods", view: FRONT, title: "The model of the rods", text: "Six rods go through the opening of the shell. SafeShell measures the gap between each rod and the rim." }] },
  { ch: "Before or live?", kind: "mode", view: BACK, part: "head", hit: 0, tabs: [
    { label: "Check", mode: "check", title: "Check: when you make a move", text: "Check finds where the head is too near the shell. It does not change the move.",
      code: 'safeshell.check("headbanger_combo").report' },
    { label: "Adjust", mode: "adjust", title: "Adjust: before you play", text: "SafeShell knows the full move before the robot starts. Use Adjust for dances, emotions and moves that you publish.",
      code: 'move = safeshell.adjust("headbanger_combo")\nsafeshell.play(move, mini)' },
    { label: "Guard", mode: "guard", title: "Guard: when the robot moves", text: "SafeShell does not know the next commands, so it makes a prediction and decreases the motion more. Use Guard for tracking and teleoperation.",
      code: "safe = safeshell.guard(mini)\nsafe.set_target(head, antennas, body_yaw)" }] },
  { ch: "Where to filter?", kind: "where", view: FAR, tabs: [
    { label: "App", title: "In the app: available now", chain: [["App"], ["SafeShell", "", true], ["Daemon", "adds tracking"], ["Motors"]],
      pros: ["Operates now, with no change to the daemon", "Can use the full move before it starts", "Uses about 12 % of one of the four processor cores of the robot"], cons: ["Filters only one app", "Does not filter the motion that the daemon adds"] },
    { label: "Daemon", title: "In the daemon: a prototype, stopped for now", chain: [["App"], ["Daemon", "adds tracking"], ["SafeShell", "", true], ["Motors"]],
      pros: ["Filters the head poses of all apps", "Filters the final pose, with tracking"], cons: ["Too slow now: a maximum of 20.7 ms in a test, for a 20 ms loop", "Needs more integration work"] }] },
  { ch: "Try it", kind: "next", view: FAR, title: "Add SafeShell to your app", text: "Give this prompt to your coding agent:", code: PROMPT, copy: true, more: `
    <p>Or read the <a href="https://github.com/cpoisson/reachy-mini-safeshell/blob/main/docs/integration.md" target="_blank" rel="noopener">integration guide</a>.</p>
    <p>We adjusted SafeShell on only one robot. Small touches can occur.</p>
    <p class="fine">We recorded the moves and the curves of Fear on one real Reachy Mini, with development versions of SafeShell. SafeShell ${sim.version} made the simulated scenes. This is a community project. It is not affiliated with or endorsed by Pollen Robotics. Robot model © Pollen Robotics, CC BY-NC-SA.</p>` },
];
const CHAPTERS = [...new Set(SCREENS.map((s) => s.ch))];

const S = { intro: false, details: false, i: 0, tab: 0, on: false, inside: false, level: 1, t: 0, room: 0, scrub: false, fly: 1, flash: 0, shell: 1, turn: 1, armed: true, sound: null };
const cur = () => { const s = SCREENS[S.i]; return s.tabs ? { ...s, ...s.tabs[S.tab] } : s; };

// Frames to play, the original as a ghost, whether this run may knock, and the curves under it.
function playing() {
  const c = cur();
  switch (c.kind) {
    case "move": return { main: c.frames[S.on ? "safeshell" : "original"], ghost: S.on && S.inside && c.frames.original, raw: !S.on,
      curves: [["Original", RED, c.frames.original.map((f) => f.gap), !S.on], ["SafeShell", TEAL, c.frames.safeshell.map((f) => f.gap), S.on]] };
    case "balance": { const L = bal[c.id].levels; return { main: L[S.level].frames, ghost: S.level > 0 && L[0].frames, raw: S.level === 0 }; }
    case "model": return { main: (c.part === "head" ? headbang : sway).runs.original };
    case "room": return { main: headbang.runs.original };
    case "nod": return { main: sim.nod.frames };
    case "predict": return { main: fear.runs.original, raw: true, curves: c.curves };
    case "rods": return { main: sway.runs.original, raw: true, curves: [["Rods to shell", WHITE, sway.runs.original.map((f) => f.gap)]] };
    case "mode": {
      if (c.mode === "check") return { main: HB[0].frames, raw: true, curves: [["Head to shell, as commanded", WHITE, sim.modes.original.command]] };
      const g = c.mode === "guard";
      return { main: g ? guard.frames : HB[1].frames, ghost: HB[0].frames, range: [-32, 32],
        curves: [["Original tilt", RED, sim.modes.original.pitch, false], [g ? "Adjusted live" : "Adjusted before", TEAL, sim.modes[c.mode].pitch]] };
    }
    default: return { main: HB[1].frames };
  }
}
let P = null;

function gauges(rows) {
  $("#gauges").hidden = !rows;
  if (rows) $("#gauges").innerHTML = rows.map(([n, v, pct, c]) => `<dt>${n}</dt><div class="bar" style="--c:${css(c)}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div><dd style="--c:${css(c)}">${v}</dd>`).join("");
}
const kept = (x) => [["Amplitude", `${x.amplitude} %`, x.amplitude, TEAL], ["Speed", `${x.speed} %`, x.speed, TEAL]];

// Rebuild the card from the state.
function draw() {
  const c = cur(); P = playing();
  $("#title").textContent = c.kind === "move" && S.on ? c.cleared : c.title;
  $("#source").textContent = c.kind === "room" ? "The SafeShell rule at the back of the head" : c.kind === "model" ? "Model on a recorded move" : c.real ? "Recorded on a real robot" : "Simulated with SafeShell"; $("#source").hidden = !c.part;
  $("#text").textContent = c.kind === "balance" ? LEVELS[S.level][1] : c.kind === "move" && S.on ? "SafeShell changes the path of the head. It does not change the timing." : c.text ?? "";
  $("#text").hidden = !$("#text").textContent;
  $$("#tabs button").forEach((b, i) => b.setAttribute("aria-pressed", i === S.tab));
  $$("#chapters button").forEach((b) => (b.textContent === c.ch ? (b.setAttribute("aria-current", "true"), b.parentElement.scrollTo({ left: b.offsetLeft - 8 })) : b.removeAttribute("aria-current")));
  $("#switches").hidden = !c.filter;
  $$("[data-on]").forEach((b) => b.setAttribute("aria-pressed", !!+b.dataset.on === S.on));
  $$("[data-inside]").forEach((b) => b.setAttribute("aria-pressed", !!+b.dataset.inside === S.inside));
  $("#speed-row").hidden = c.kind !== "room"; $("#level-row").hidden = c.kind !== "balance";
  $("#level-out").textContent = LEVELS[S.level][0];
  if (c.kind === "balance") { const L = bal[c.id].levels[S.level]; gauges([["Gap", L.gap > 0 ? `${L.gap.toFixed(1)} mm` : "hits", 5 * L.gap, L.gap > 0 ? TEAL : RED], ...kept(L)]); }
  else gauges(c.kind === "nod" ? kept({ amplitude: 100, speed: 100 }) : c.kind === "mode" && c.mode !== "check" ? kept(sim.modes[c.mode]) : null);
  $("#legend").hidden = $("#chart").hidden = !P.curves;
  $("#legend").replaceChildren(...(P.curves ?? []).map(([n, col]) => { const li = document.createElement("li"); li.textContent = n; li.style.setProperty("--c", css(col)); return li; }));
  const d = c.chain ?? c.diagram;
  $("#diagram").hidden = !d;
  if (d) $("#diagram").innerHTML = d.map(([a, b, on]) => `<div class="${on ? "on" : ""}">${a}${b ? `<small>${b}</small>` : ""}</div>`).join("<b>→</b>");
  $("#pre").hidden = !c.code; $("#code").textContent = c.code ?? "";
  $("#pre").classList.toggle("prompt", !!c.copy); $("#copy").hidden = !c.copy; $("#copy").textContent = "Copy";
  const list = (k, items) => `<ul class="${k}">${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  $("#more").innerHTML = c.pros ? `<div class="sides">${list("pros", c.pros)}${list("cons", c.cons)}</div>` : c.more ?? "";
  $("#gap").hidden = !c.part || c.kind === "balance" || (c.kind === "move" && !S.inside);
  $("#part").textContent = c.kind === "room" ? "necessary gap" : `${c.part === "head" ? "head" : "rod"} to shell`;
  $("#back").hidden = S.i === 0;
  const next = SCREENS[S.i + 1];
  $("#next").innerHTML = !next ? "<span>View on </span>GitHub ↗" : next.ch === SCREENS[S.i].ch ? "Next →" : `Next<span>: ${next.ch}</span> →`;
  // On a phone the card is small, so that the robot stays in view: the rest opens with Details.
  $("#details").hidden = !(P.curves || c.code || c.pros || c.more); $("#details").setAttribute("aria-expanded", S.details);
  $("main").classList.toggle("closed", !S.details);
  $("#count").textContent = `${S.i + 1} / ${SCREENS.length}`;
  resize();
}
function page(intro) { S.intro = intro; document.body.classList.toggle("intro", intro); ring.visible = false; }
function home() {
  page(true); Object.assign(S, { t: 0, armed: true, flash: 0, shell: 1 });
  for (const o of [ghost.group, cushion, cmdHead, model.group, spark]) o.visible = false;
  MAT.shell.opacity = 1; MAT.shell.depthWrite = true;
  resize(); history.replaceState(null, "", location.pathname);
}
function show(i, tab = 0) {
  page(false); if (i !== S.i) S.details = false;
  Object.assign(S, { i, tab, t: 0, on: false, inside: SCREENS[i].filter ? false : true, armed: true, fly: 1 });
  $("#tabs").hidden = !SCREENS[i].tabs;
  $("#tabs").replaceChildren(...(SCREENS[i].tabs ?? []).map((t, k) => { const b = document.createElement("button"); b.textContent = t.label; b.onclick = () => { wake(); show(i, k); }; return b; }));
  draw(); $("main").scrollTop = 0;
  history.replaceState(null, "", i ? `#${CHAPTERS.indexOf(SCREENS[i].ch) + 1}` : location.pathname);
}
const wake = () => (S.sound ??= new (window.AudioContext || window.webkitAudioContext)());
$("#chapters").replaceChildren(...CHAPTERS.map((ch) => { const b = document.createElement("button"); b.textContent = ch; b.onclick = () => show(SCREENS.findIndex((s) => s.ch === ch)); return b; }));
$("#back").onclick = () => show(S.i - 1); $("#home").onclick = home;
$("#copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("#code").textContent); $("#copy").textContent = "Copied"; }
  catch { getSelection().selectAllChildren($("#code")); }  // no clipboard access: leave the prompt selected
};
$("#details").onclick = () => { S.details = !S.details; draw(); $("main").scrollTop = 0; };
$("#start").onclick = () => { wake(); show(0); }; $("#start").disabled = false;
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

// The same conditions as in style.css: card beside the robot, compact card.
const side = matchMedia("(min-width:900px),(orientation:landscape) and (max-height:500px)"), small = matchMedia("(max-width:560px),(max-height:500px)");
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // The robot is centred in what the card leaves free: beside it on a wide screen, above it otherwise.
  const m = $(S.intro ? "#intro" : "main"), wide = !S.intro && side.matches;
  S.card = wide ? 0 : m.offsetHeight / innerHeight;
  S.top = small.matches && !wide && !S.intro ? $("header").getBoundingClientRect().bottom / innerHeight : 0;
  camera.setViewOffset(innerWidth, innerHeight, wide ? (innerWidth - m.offsetLeft) / 2 : 0, wide ? -20 : innerHeight * (S.top ? (S.card - S.top) / 2 : Math.max(0, S.card / 2 - (S.intro ? 0.01 : 0.03))), innerWidth, innerHeight);
  S.fly = 1;
}
addEventListener("resize", resize);

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, pos = new THREE.Vector3(), tgt = new THREE.Vector3();
function step(dt, render = true) {
  if (S.intro) return intro(dt, render);
  const c = cur(), see = !!c.part && S.inside, k = calm ? 1 : 1 - Math.exp(-dt * 3.2);
  let f = frameAt(P.main, S.t);
  if (c.kind === "room") {
    const v = +$("#speed").value; S.room += (roomAt(v) - S.room) * (calm ? 1 : 1 - Math.exp(-dt * 8));
    S.t = timeAtGap(S.room); setCushion(S.room); $("#speed-out").textContent = `${v} mm/s`;
  } else if (!S.scrub) {
    S.t += dt * (!see ? 1 : c.kind === "balance" || c.kind === "nod" ? 0.6 : f.gap < WATCH ? 0.13 : 0.45);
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
  fly(see, see ? c.view : FAR, k);
  if (P.curves) drawChart();
  if (render) renderer.render(scene, camera);
}
function fly(see, view, k) {
  if (S.fly) {
    // Back off so that the robot, about 1.6 card-free screens tall when close, stays in the free area.
    const free = 1 - S.card - S.top, tall = innerHeight > innerWidth, zoom = see ? Math.max(tall ? 1.75 : 1.25, 0.72 / free) : Math.max(tall ? 1.6 : 1.05, (S.intro ? 0.8 : 0.72) / free);
    tgt.set(0, 0, see ? 150 : 172); pos.fromArray(view).sub(tgt).multiplyScalar(zoom).add(tgt);
    camera.position.lerp(pos, k); controls.target.lerp(tgt, k);
    if (camera.position.distanceTo(pos) < 0.5) S.fly = 0;
  }
  controls.update();
}
// The first page: the recorded Headbang, its first half as the original, its second half with SafeShell.
const INTRO = headbang.runs, HALF = INTRO.original.length / RATE / 2, BLEND = 0.4, WORST = INTRO.original.reduce((m, f, i, F) => (f.gap < F[m].gap ? i : m), 0) / RATE;
function intro(dt, render) {
  S.t = calm ? WORST : (S.t + dt) % (2 * HALF - 0.04);
  const safe = calm ? 0 : S.t < BLEND ? 1 - S.t / BLEND : Math.min(Math.max((S.t - HALF) / BLEND, 0), 1);
  const a = frameAt(INTRO.original, S.t), b = frameAt(INTRO.safeshell, S.t), f = { ...a };
  for (const n of ["head", "low", "top", "motors", "ant"]) f[n] = lerp(a[n], b[n], safe);
  body.rotation.z = a.yaw; rig.pose(f);
  const hit = safe === 0 && a.gap < 2;
  if (hit && S.armed) { S.armed = false; S.flash = 1; S.at = a.at; }
  if (a.gap > 3.5) S.armed = true;
  S.flash = calm ? 0.6 : Math.max(0, S.flash - dt * 2.2);
  spark.visible = S.flash > 0 && safe < 1; if (spark.visible) spark.position.fromArray(calm ? a.at : S.at);
  spark.scale.setScalar(6 + 30 * (1 - S.flash)); spark.material.opacity = 0.85 * S.flash; spark.material.color.setHex(RED);
  const up = (S.t - HALF + 0.3) / 0.9; // ring: from foot to head, over the change
  ring.visible = !calm && up > 0 && up < 1; ring.position.z = 330 * up; ring.material.opacity = Math.sin(Math.PI * Math.min(Math.max(up, 0), 1));
  $("#run").classList.toggle("safe", !calm && S.t >= HALF);
  fly(false, [470, -600, 270], calm ? 1 : 1 - Math.exp(-dt * 3.2));
  if (render) renderer.render(scene, camera);
}
const start = CHAPTERS[+location.hash.slice(1) - 1];
start ? show(SCREENS.findIndex((s) => s.ch === start)) : home();
camera.position.set(...FAR).multiplyScalar(1.4); controls.target.set(0, 0, 172);
window.demo = { camera, spark, S, SCREENS, home, show, step, playing };
let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05); last = now; step(dt); });
