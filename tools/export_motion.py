"""Export robot recordings of a move for the page: head pose, rods, antennas and rod-to-rim gap per frame.

Reads the robot logs and the rod model of reachy_mini_collisions_study. In an environment with reachy_mini,
reachy-mini-safeshell, scipy and coal:

    PYTHONPATH=../reachy_mini_collisions_study python tools/export_motion.py

Lengths are in mm, in the frame that turns with the body (z up). Rod gap: distance from the rod's axis to the rim
band of Pollen's shell mesh, minus the rod's 2.5 mm radius. Head gap: SafeShell's clearance on the pollen-fine meshes.
Runs were chosen among those the operator labelled: every original with a hit has a protected run without one.
"""

import json
from pathlib import Path

import numpy as np
import reachy_collision
from reachy_collision.frames import world_to_body
from reachy_collision.geometry import HEAD_Z_OFFSET, T_BD0
from reachy_collision.kinematics import Kinematics
from reachy_collision.rod_lip import RodLip
from reachy_collision.rods import R_SHAFT, StewartRods
from reachy_mini_safeshell import Envelope

STUDY = Path(reachy_collision.__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parents[1] / "site/data"
RATE = 50.0
SCENES = {  # part: what the gap measures; the protected run is None when SafeShell leaves the move unchanged
    "sway": ("rods", "20261218-180641_side_to_side_sway_off", "20261218-180654_side_to_side_sway_v2"),
    "headbang": ("head", "20261217-223707_headbanger_combo_off", "20261217-223720_headbanger_combo_v2"),
    "lonely": ("head", "20261217-223451_lonely1_off", "20261217-223506_lonely1_v2"),
    "fear": ("head", "20261217-223538_fear1_off", "20261217-223546_fear1_v2"),
}
# A move designed to rest on the shell: original, SafeShell, and the study's first filter, with a fixed 8 mm margin.
WAITING = {"original": "20261217-224204_waiting_off", "safeshell": "20261217-224818_waiting_v2", "fixed": "20261217-203046_waiting_on"}


def mat(x):
    return np.array(x["m"], float).reshape(4, 4)


def recording(run):
    rows = [json.loads(line) for line in open(STUDY / f"logs/ui/{run}.jsonl")]
    ticks = [r for r in rows if r["event"] == "tick"]
    t0 = ticks[0]["scheduled"] - ticks[0]["trajectory_s"]
    end = ticks[-1]["trajectory_s"]
    t, T, ant, yaw = [], [], [], []
    for r in rows:
        if r["event"] == "state" and 0 <= r["received"] - t0 <= end:
            m = r["measured"]
            if t and r["received"] - t0 <= t[-1]:
                continue
            t.append(r["received"] - t0)
            T.append(world_to_body(mat(m["head_pose"]), m["body_yaw"]))
            ant.append(m["antennas_position"])
            yaw.append(m["body_yaw"])
    return np.array(t), np.array(T), np.column_stack([ant, yaw]), end


def resample(t, T, ant, ts):
    from scipy.spatial.transform import Rotation, Slerp

    ts = np.clip(ts, t[0], t[-1])
    out = np.tile(np.eye(4), (len(ts), 1, 1))
    out[:, :3, :3] = Slerp(t, Rotation.from_matrix(T[:, :3, :3]))(ts).as_matrix()
    for k in range(3):
        out[:, k, 3] = np.interp(ts, t, T[:, k, 3])
    return out, np.stack([np.interp(ts, t, ant[:, k]) for k in range(ant.shape[1])], 1)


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


def export(run, ts, part):
    t, T, ant, _ = recording(run)
    frames = pose_frames(*resample(t, T, ant, ts), part)
    print(f"{run}: {len(frames)} frames, smallest {part} gap {min(f['gap'] for f in frames):.2f} mm")
    return frames


def pose_frames(T, ant, part):
    """What the page draws for head poses T (body frame) and rows of (right antenna, left antenna, body yaw)."""
    kin, lip, rods = Kinematics(automatic_body_yaw=False), RodLip(), StewartRods()
    env = Envelope("pollen-fine")
    frames = []
    for X, a in zip(T, ant):
        j = kin.ik(X, 0.0)[1:]
        if np.all(np.isfinite(j)):
            q = j  # else out of the motors' reach: keep the last angles
        low, top, horns = rods.ends(X, q)
        c, az, *_ = lip.per_rod(X, q)
        gap = np.asarray(c) - R_SHAFT * 1e3
        i = int(np.argmin(gap))
        at = world(closest_on_rim(lip, low[i], top[i], az[i])[None])[0]
        d = float(gap[i])
        if part == "head":
            c = env.clearance_body(X)
            d, i, at = c.signed_mm, -1, c.witness_shell * 1e3 + [0, 0, HEAD_Z_OFFSET * 1e3]
        H = X.copy()
        H[:3, 3] *= 1e3
        frames.append(dict(head=H[:3].round(4).ravel().tolist(), low=world(low).round(2).ravel().tolist(),
                           top=world(top).round(2).ravel().tolist(), motors=np.round(q, 4).tolist(),
                           ant=a[:2].round(3).tolist(), yaw=round(float(a[2]), 4), gap=round(d, 2), rod=i,
                           at=at.round(1).tolist()))
    return frames


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (part, *runs) in SCENES.items():
        runs = {k: r for k, r in zip(("original", "safeshell"), runs) if r}
        ts = np.arange(0, min(recording(r)[3] for r in runs.values()), 1 / RATE)
        data = dict(part=part, rate=RATE, runs={k: export(r, ts, part) for k, r in runs.items()})
        (OUT / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")))
    ts = np.arange(0, min(recording(r)[3] for r in WAITING.values()), 1 / RATE)
    data = dict(part="head", rate=RATE, runs={k: export(r, ts, "head") for k, r in WAITING.items()})
    (OUT / "waiting.json").write_text(json.dumps(data, separators=(",", ":")))


if __name__ == "__main__":
    main()
