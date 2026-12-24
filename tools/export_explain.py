"""Export what two principles show, computed by SafeShell itself: site/data/explain.json.

Same environment as export_motion.py. fear: the commands sent, and the gap they leave, the gap the shipped tracking
model predicts from them and the gap measured on the robot. room: the gap the shipped settings ask for at the back of
the rim, by approach speed: none for a slow approach (slow contact, it may rest on the shell), else the larger of the
margin on commands and the head rule on the predicted pose, with its margin. model: the convex shapes of the head and shell, the rim the rods are
checked against, and the closest point on the head for each frame of the recorded Headbang. rim: the back of the opening.
"""

import json
from pathlib import Path

import numpy as np
import reachy_mini
from export_motion import OUT, RATE, SCENES, STUDY, recording, resample, world
from reachy_collision.frames import world_to_body
from reachy_collision.geometry import HEAD_Z_OFFSET
from reachy_collision.rod_lip import RodLip
from reachy_mini_safeshell import Envelope
from reachy_mini_safeshell._core._ext import native
from reachy_mini_safeshell._core.geometry import get_profile
from scipy.spatial import ConvexHull

BACK = 180.0  # azimuth of the back of the rim [deg]
SLOW = 20.0  # slow_mm_s [mm/s]: a default of the crate (safeshell::config::PredictiveConfig), not in the shipped file


def sent(run, ts):
    rows = [r for r in map(json.loads, open(STUDY / f"logs/ui/{run}.jsonl")) if r["event"] == "tick"]
    t = np.array([r["trajectory_s"] for r in rows])
    T = np.array([world_to_body(np.array(r["requested"]["head"]), r["requested"]["body_yaw"]) for r in rows])
    return resample(t, T, np.zeros((len(t), 1)), ts)[0]


def points(piece, frame=np.eye(4)):
    """Vertices of a collision piece's binary STL files, placed [m]."""
    tri = np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    V = np.vstack([np.frombuffer(Path(f).read_bytes()[84:], tri)["v"].reshape(-1, 3) for f in piece.sources])
    T = frame @ np.asarray(piece.T)
    return V @ T[:3, :3].T + T[:3, 3]


def hull(P):
    """Triangles of the convex hull, on a 2 mm grid: light enough to download, for display only."""
    P = np.unique((P / 2).round() * 2, axis=0)
    h = ConvexHull(P)
    F = []
    for s, eq in zip(h.simplices, h.equations):  # outward winding
        a, b, c = P[s]
        F.append(s if np.cross(b - a, c - a) @ eq[:3] > 0 else s[::-1])
    return P[np.array(F)].reshape(-1, 3).astype(int).ravel().tolist()


def main():
    env, prof, lip = Envelope("pollen-fine"), get_profile("pollen-fine"), RodLip()
    f = native.PredictiveFilter(prof.native(), str(Path(reachy_mini.__file__).parent))
    pose = lambda X: np.c_[X[:3, :3], X[:3, 3] * 1e3].round(4).ravel().tolist()  # noqa: E731
    gap = lambda X: round(float(env.clearance_body(X, witness=False)), 2)  # noqa: E731
    runs = dict(original=SCENES["fear"][1])
    ts = np.arange(0, min(recording(r)[3] for r in runs.values()), 1 / RATE)
    fear = {}
    for k, run in runs.items():
        C = sent(run, ts)
        P = f.predict_move(np.ascontiguousarray(C))["poses"]
        t, T, ant, _ = recording(run)
        M = resample(t, T, ant, ts)[0]
        fear[k] = dict(command=[pose(X) for X in C], commandGap=[gap(X) for X in C], predictedGap=[gap(X) for X in P],
                       robotGap=[gap(X) for X in M])
        print(k, {g: min(fear[k][g]) for g in ("commandGap", "predictedGap", "robotGap")})
    v, cfg = list(range(0, 251, 5)), json.loads(native.shipped_config())
    room = [0.0 if x <= SLOW else round(max(cfg["head_target_mm"], f.head_need(BACK, float(x)) + cfg["head_margin_mm"]), 2)
            for x in v]
    rim = world(np.array([lip.band[a, 0] for a in range(360)]))
    phi = np.degrees(np.arctan2(rim[:, 1], rim[:, 0])) % 360
    rim = rim[np.argsort(phi)][(np.sort(phi) > BACK - 40) & (np.sort(phi) < BACK + 40)]
    run = SCENES["headbang"][1]
    n = len(json.loads((OUT / "headbang.json").read_text())["runs"]["original"])
    t, T, ant, _ = recording(run)
    H = resample(t, T, ant, np.arange(n) / RATE)[0]
    model = dict(head=hull(points(prof.head[0], prof.T_head_xl) * 1e3), shell=[hull(world(points(p))) for p in prof.shell],
                 rim=world(np.array([lip.band[a, 0] for a in range(0, 360, 3)])).round(1).tolist(),
                 onHead=[(env.clearance_body(X).witness_head * 1e3 + [0, 0, HEAD_Z_OFFSET * 1e3]).round(1).tolist() for X in H])
    (OUT / "explain.json").write_text(json.dumps(dict(
        fear=fear, room=dict(speed=v, mm=room), rim=rim.round(1).tolist(), model=model), separators=(",", ":")))


if __name__ == "__main__":
    main()
