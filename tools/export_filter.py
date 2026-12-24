"""Export the simulated scenes, computed with the installed reachy-mini-safeshell: site/data/sim.json.

balance: two dances filtered with wider and wider margins, drawn as the shipped tracking model predicts the robot.
modes: Headbang through adjust (whole move known) and through the live filter, one tick at a time.
nod: a move SafeShell leaves unchanged. library: how many library moves adjust returns unchanged.
Same environment as export_motion.py.
"""

import json
from pathlib import Path

import numpy as np
import reachy_mini
import reachy_mini_safeshell as safeshell
from export_motion import OUT, RATE, pose_frames
from reachy_collision.frames import world_to_body
from reachy_mini_safeshell._core._ext import native
from reachy_mini_safeshell._core.check import library_names
from reachy_mini_safeshell._core.geometry import get_profile
from scipy.spatial.transform import Rotation

RM, GEO = str(Path(reachy_mini.__file__).parent), get_profile("pollen-fine")
EXTRA = [None, 0, 5, 10, 20]  # mm added to every margin of the shipped settings; None: no filter
BALANCE = {"headbang": ("dance:headbanger_combo", "head", 4), "sway": ("dance:side_to_side_sway", "rods", 1)}  # main axis


def axes(H):
    return np.c_[H[:, :3, 3] * 1e3, Rotation.from_matrix(H[:, :3, :3]).as_euler("xyz", degrees=True)]


def predicted(H, yaw):
    B = np.ascontiguousarray([world_to_body(h, b) for h, b in zip(H, yaw)])
    P = np.array(native.PredictiveFilter(GEO.native(), RM).predict_move(B)["poses"], float)
    for k in range(1, len(P)):
        if not np.all(np.isfinite(P[k])):
            P[k] = P[k - 1]
    return P


def filtered(tr, extra):
    if extra is None:
        return tr.head, tr.body_yaw
    m = json.loads(native.shipped_config())
    over = dict(rate_hz=RATE, head_margin_mm=m["head_margin_mm"] + extra, head_target_mm=m["head_target_mm"] + extra,
                rod_margin_mm=[x + extra for x in m["rod_margin_mm"]])
    if extra:
        # Slow contact off: with a margin on commands wider than its 6 mm band, a move that never enters the band
        # counts as slow (Sway at +20 mm), and is let down past the added margins.
        over.update(slow_mm_s=0.0, slow_band_mm=1000.0)
    r = native.PredictiveFilter(GEO.native(), RM, overrides=json.dumps(over)).run(np.ascontiguousarray(tr.head), [float(x) for x in tr.body_yaw], tr.name)
    return np.asarray(r["pose"]), np.asarray(r["body_yaw"], float)


def frames(tr, H, yaw, part):
    ant = np.array([a if a is not None else [0, 0] for a in tr.antennas], float)
    return pose_frames(predicted(H, yaw), np.column_stack([ant, yaw]), part)


def kept(H, H0, axis):
    """Share of the original's range and of its RMS speed, along the move's main axis [%]."""
    a, b = axes(H)[:, axis], axes(H0)[:, axis]
    rms = lambda x: np.sqrt(np.mean(np.diff(x) ** 2))  # noqa: E731
    return round(100 * np.ptp(a) / np.ptp(b)), round(100 * rms(a) / rms(b))


def main():
    out = dict(balance={}, version=safeshell.__version__)
    for name, (move, part, axis) in BALANCE.items():
        tr, levels = safeshell.load(move), []
        for e in EXTRA:
            H, yaw = filtered(tr, e)
            F = frames(tr, H, yaw, part)
            amp, speed = kept(H, tr.head, axis)
            levels.append(dict(extra=e, amplitude=amp, speed=speed, gap=min(f["gap"] for f in F), frames=F))
            print(name, e, {k: v for k, v in levels[-1].items() if k != "frames"})
        out["balance"][name] = dict(part=part, levels=levels)

    tr = safeshell.load("dance:headbanger_combo")
    p = safeshell.adjust(tr, cache=False)
    f, live, yaw = safeshell.SafePoseFilter(rate_hz=RATE), [], []
    for h, b in zip(tr.head, tr.body_yaw):
        pose, y = f.step(h, float(b), tr.name)[:2]
        live.append(pose), yaw.append(y)
    live, yaw = np.array(live), np.array(yaw, float)
    v = safeshell.check(tr)
    out["modes"] = {}
    for k, H, y in (("original", tr.head, tr.body_yaw), ("adjust", p.head, p.body_yaw), ("guard", live, yaw)):
        F, (amp, speed) = frames(tr, H, y, "head"), kept(H, tr.head, 4)  # original, adjust: balance levels 0, 1
        cmd = pose_frames(np.array([world_to_body(h, b) for h, b in zip(H, y)]), np.zeros((len(H), 3)), "head")
        out["modes"][k] = dict(frames=F if k == "guard" else None, command=[c["gap"] for c in cmd], pitch=axes(H)[:, 4].round(2).tolist(), amplitude=amp, speed=speed)
        print(k, "amplitude", amp, "speed", speed, "predicted gap", min(x["gap"] for x in F), "changed ticks", int(np.sum(np.abs(axes(H) - axes(tr.head)).max(1) > 0.05)))
    print(v.report[:300])

    nod = safeshell.load("dance:simple_nod")
    q = safeshell.adjust(nod, cache=False)
    out["nod"] = dict(frames=frames(nod, nod.head, nod.body_yaw, "head"), changed=q.meta["frames_modified"])
    names = library_names()
    same = [n for n in names if safeshell.adjust(safeshell.load(n), cache=False).meta["frames_modified"] == 0]
    out["library"] = dict(moves=len(names), unchanged=len(same))
    print(out["library"], "nod changed", out["nod"]["changed"])
    (OUT / "sim.json").write_text(json.dumps(out, separators=(",", ":"), allow_nan=False))


if __name__ == "__main__":
    main()
