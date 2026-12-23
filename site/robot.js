// The 3D stage: Reachy Mini posed from exported frames, and the overlays the screens turn on.
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { toCreasedNormals } from "./vendor/utils/BufferGeometryUtils.js";

export const TEAL = 0x2fd6c3, AMBER = 0xffb03a, RED = 0xff5a4d, BLUE = 0x6fa8ff, WHITE = 0xf3efe6;
export { THREE };
const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); });
export const [robot, gltf, explain, sim, sway, headbang, lonely, fear] = await Promise.all([
  json("data/robot.json"), new GLTFLoader().loadAsync("data/robot.glb"),
  ...["explain", "sim", "sway", "headbang", "lonely", "fear"].map((n) => json(`data/${n}.json`))])
  .catch((e) => { for (const s of ["#title", "#pitch"]) document.querySelector(s).textContent = "The robot could not be loaded. Reload the page."; throw e; });

export const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector("#stage"), antialias: true, alpha: true });
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(30, 1, 10, 4000);
camera.up.set(0, 0, 1);
export const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 180, maxDistance: 1500 });
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3c44, 1.9));
const key = new THREE.DirectionalLight(0xfff2df, 2.2); key.position.set(400, -300, 700); scene.add(key);
const rim = new THREE.DirectionalLight(0x7fe9ff, 1.1); rim.position.set(-400, 300, 200); scene.add(rim);

const row12 = (a, o = 0) => new THREE.Matrix4().set(...a.slice(o, o + 12), 0, 0, 0, 1);
const geo = {};
gltf.scene.traverse((o) => { if (o.isMesh) { geo[o.name] = toCreasedNormals(o.geometry, 0.6); } });
export const MAT = {
  light: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2c3338, roughness: 0.45 }),
  shell: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.6, transparent: true, side: THREE.DoubleSide }),
};

export const body = new THREE.Group(), fixed = new THREE.Group(), foot = new THREE.Group(); // body turns on the foot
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
  // colour: of the rod nearest the rim, or null
  pose(f, colour = null) {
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
        const c = i === f.rod ? colour : null;
        m.material.color.setHex(c ?? 0xc9d2d4); m.material.emissive.setHex(c ?? 0); m.material.emissiveIntensity = 0.6;
      }
    });
    this.horns.forEach((h, i) => (h.rotation.z = f.motors[i]));
  }
}
export const rig = new Rig(false), ghost = new Rig(true);
export const spark = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: RED, transparent: true, depthTest: false }));
spark.renderOrder = 9; body.add(spark);

// The first page: a teal ring that goes up the robot when SafeShell starts.
export const ring = new THREE.Mesh(new THREE.TorusGeometry(112, 1.6, 10, 90), new THREE.MeshBasicMaterial({ color: TEAL, transparent: true }));
ring.visible = false; scene.add(ring);

// The command, as a blue ghost of the head.
export const cmdHead = still(new THREE.Group()); body.add(cmdHead);
for (const k of ["light", "dark"]) mesh(`head_${k}`, new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.2, depthWrite: false }), cmdHead);
export function setHead(o, m) { o.matrix.copy(row12(m)); o.matrix.elements[14] += robot.headZ; o.matrixWorldNeedsUpdate = true; }

// The room the head must leave at the back of the rim, as a cushion of that radius.
const rimCurve = new THREE.CatmullRomCurve3(explain.rim.map((p) => new THREE.Vector3(...p)));
export const cushion = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.45, depthWrite: false }));
cushion.renderOrder = 8; body.add(cushion);
let radius = -1;
export function setCushion(r) {
  if (Math.abs(r - radius) < 0.05) return;
  radius = r; cushion.geometry.dispose(); cushion.geometry = new THREE.TubeGeometry(rimCurve, 60, Math.max(r, 0.3), 16);
}

// SafeShell's collision model: convex shapes for the head and shell, the rim for the rods, and the closest points.
const shape = (tri, color, opacity) => {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, flatShading: true, transparent: true, opacity, depthWrite: false }));
};
export const model = { group: new THREE.Group(), shell: new THREE.Group(), head: still(new THREE.Group()) };
const HUES = [0x4fc3f7, 0x7e8cff, 0x4dd0b5, 0xb388ff, 0x64b5f6, 0x81c784, 0x9fa8da];
explain.model.shell.forEach((h, i) => model.shell.add(shape(h, HUES[i], 0.32)));
model.head.add(shape(explain.model.head, AMBER, 0.42));
model.rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(explain.model.rim.map((p) => new THREE.Vector3(...p)), true), 240, 1.4, 8, true),
  new THREE.MeshBasicMaterial({ color: BLUE }));
const link = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 10), new THREE.MeshBasicMaterial({ color: WHITE, depthTest: false }));
const ends = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(2.8, 16, 12), new THREE.MeshBasicMaterial({ color: WHITE, depthTest: false })));
for (const m of [link, ...ends]) m.renderOrder = 10;
model.group.add(model.shell, model.head, model.rim, link, ...ends); body.add(model.group);
// Join point a, or the point of rod f.rod nearest to b when a is null, to b on the shell.
export function joinClosest(f, a) {
  vb.fromArray(f.at);
  if (a) va.fromArray(a);
  else new THREE.Line3(new THREE.Vector3().fromArray(f.low, 3 * f.rod), new THREE.Vector3().fromArray(f.top, 3 * f.rod)).closestPointToPoint(vb, true, va);
  ends[0].position.copy(va); ends[1].position.copy(vb);
  link.position.copy(va).add(vb).multiplyScalar(0.5); link.scale.y = Math.max(va.distanceTo(vb), 0.01);
  link.quaternion.setFromUnitVectors(X, vb.clone().sub(va).normalize());
}
