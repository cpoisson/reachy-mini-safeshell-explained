"""Export robot recordings of a move for the page: head pose, rods, antennas and rod-to-rim gap per frame.

Run with the Python environment of reachy_mini_collisions_study, whose logs and rod model it reads:

    STUDY=../reachy_mini_collisions_study
    PYTHONPATH=$STUDY $STUDY/.venv/bin/python tools/export_motion.py

Lengths are in mm, in the world frame (z up). The gap is the distance from the rod's axis to the rim band of
Pollen's shell mesh, minus the rod's 2.5 mm radius.
"""

import json
from pathlib import Path

import numpy as np
import reachy_collision
from reachy_collision.frames import world_to_body
from reachy_collision.geometry import T_BD0
from reachy_collision.kinematics import Kinematics
from reachy_collision.rod_lip import RodLip
from reachy_collision.rods import R_SHAFT, StewartRods, seg_seg

STUDY = Path(reachy_collision.__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parents[1] / "site/data"
RATE = 50.0
SCENES = {"sway": {"move": "side_to_side_sway",
                   "original": "20261218-180641_side_to_side_sway_off",
                   "safeshell": "20261218-180654_side_to_side_sway_v2"}}


def mat(x):
    return np.array(x["m"], float).reshape(4, 4)


def recording(run):
    rows = [json.loads(line) for line in open(STUDY / f"logs/ui/{run}.jsonl")]
    ticks = [r for r in rows if r["event"] == "tick"]
    t0 = ticks[0]["scheduled"] - ticks[0]["trajectory_s"]
    end = ticks[-1]["trajectory_s"]
    t, T, ant = [], [], []
    for r in rows:
        if r["event"] == "state" and 0 <= r["received"] - t0 <= end:
            m = r["measured"]
            if t and r["received"] - t0 <= t[-1]:
                continue
            t.append(r["received"] - t0)
            T.append(world_to_body(mat(m["head_pose"]), m["body_yaw"]))
            ant.append(m["antennas_position"])
    return np.array(t), np.array(T), np.array(ant), end


def resample(t, T, ant, ts):
    from scipy.spatial.transform import Rotation, Slerp

    ts = np.clip(ts, t[0], t[-1])
    out = np.tile(np.eye(4), (len(ts), 1, 1))
    out[:, :3, :3] = Slerp(t, Rotation.from_matrix(T[:, :3, :3]))(ts).as_matrix()
    for k in range(3):
        out[:, k, 3] = np.interp(ts, t, T[:, k, 3])
    return out, np.stack([np.interp(ts, t, ant[:, k]) for k in range(2)], 1)


def world(p):
    return (T_BD0[:3, :3] @ np.asarray(p).T).T * 1e3 + T_BD0[:3, 3] * 1e3


def closest_on_rim(lip, a, b, i_az):
    """Closest rim-band point to the rod axis (dense search near the rod's azimuth)."""
    d = (np.arange(-12, 13) + int(round(i_az))) % 360
    P = lip.band[d].reshape(-1, 3)
    P = P[~np.isnan(P[:, 0])]
    s = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    k = np.argmin(np.linalg.norm(a + s[:, None] * (b - a) - P, axis=1))
    return P[k]


def export(run, ts):
    t, T, ant, _ = recording(run)
    T, ant = resample(t, T, ant, ts)
    kin, lip, rods = Kinematics(automatic_body_yaw=False), RodLip(), StewartRods()
    frames = []
    for X, a in zip(T, ant):
        q = kin.ik(X, 0.0)[1:]
        low, top, horns = rods.ends(X, q)
        c, az, *_ = lip.per_rod(X, q)
        gap = np.asarray(c) - R_SHAFT * 1e3
        i = int(np.argmin(gap))
        hit = closest_on_rim(lip, low[i], top[i], az[i])
        H = X.copy()
        H[:3, 3] *= 1e3
        frames.append(dict(head=H[:3].round(4).ravel().tolist(), low=world(low).round(2).ravel().tolist(),
                           top=world(top).round(2).ravel().tolist(), motors=np.round(q, 4).tolist(),
                           ant=a.round(3).tolist(), gap=gap.round(2).tolist(), at=world(hit[None])[0].round(1).tolist()))
    g = np.array([f["gap"] for f in frames])
    print(f"{run}: {len(frames)} frames, smallest gap {g.min():.2f} mm on rod {np.unravel_index(g.argmin(), g.shape)[1] + 1}; "
          f"per rod {g.min(0).round(2).tolist()}")
    return frames


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, s in SCENES.items():
        end = min(recording(s[k])[3] for k in ("original", "safeshell"))
        ts = np.arange(0, end, 1 / RATE)
        data = dict(move=s["move"], rate=RATE, runs={k: export(s[k], ts) for k in ("original", "safeshell")})
        (OUT / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")))


if __name__ == "__main__":
    main()
