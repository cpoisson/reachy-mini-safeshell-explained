"""Build site/data/robot.glb from the visual meshes of the installed reachy_mini (needs trimesh, fast-simplification).

One node per moving part, in mm: base, shell and inner in the world frame; head parts in the SDK head frame;
each antenna about its own joint; one motor horn, placed six times by the page.
"""

import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import reachy_mini
import trimesh
from trimesh.transformations import euler_matrix, rotation_matrix

URDF = Path(reachy_mini.__file__).parent / "descriptions/reachy_mini/urdf/robot.urdf"
OUT = Path(__file__).resolve().parents[1] / "site/data"
HEAD_Z = 0.177
SKIP = re.compile(r"phs_|bts2|b3b|led_cap|speaker|bearing|head_mic|neck_ref|carter")
DARK = re.compile(r"glasses|lens|arducam|case|horn|ball|plate|tricap|arm_3|antenna\.stl|antenna_body")


def origin(e):
    o = e.find("origin")
    xyz, rpy = ([float(v) for v in o.get(k, "0 0 0").split()] for k in ("xyz", "rpy"))
    T = euler_matrix(*rpy, axes="sxyz")
    T[:3, 3] = xyz
    return T


def main():
    root = ET.parse(URDF).getroot()
    J = {j.get("name"): j for j in root.findall("joint")}
    L = {x.get("name"): x for x in root.findall("link")}
    T_bd = origin(J["yaw_body"])
    head_inv = np.linalg.inv(origin(J["head_frame"]))
    parts = {}

    def add(link, node, T, only=None):
        for v in L[link].findall("visual"):
            f = v.find("geometry/mesh").get("filename").split("/")[-1]
            if SKIP.search(f) or (only and not only(f)):
                continue
            m = trimesh.load(URDF.parent / "assets" / f)
            m.merge_vertices()
            small = m.extents.max() < 0.045
            n = 700 if small else 5000
            if len(m.faces) > n:
                m = m.simplify_quadric_decimation(face_count=n)
            m.apply_transform(T @ origin(v))
            m.apply_scale(1000)
            parts.setdefault(f"{node}_{'dark' if DARK.search(f) else 'light'}", []).append(m)

    add("body_foot_3dprint", "base", np.eye(4))
    add("body_down_3dprint", "shell", T_bd, lambda f: f.startswith(("body_top", "body_down")))
    add("body_down_3dprint", "inner", T_bd, lambda f: not f.startswith(("body_top", "body_down")))
    add("xl_330", "head", head_inv)
    for side in ("right", "left"):
        add(J[f"{side}_antenna"].find("child").get("link"), f"{side}antenna", np.eye(4))
    add("dc15_a01_horn_dummy", "horn", np.eye(4))

    scene = trimesh.Scene()
    for name, ms in parts.items():
        m = trimesh.util.concatenate(ms)
        m.visual = trimesh.visual.ColorVisuals()
        scene.add_geometry(m, node_name=name, geom_name=name)
        print(f"{name:20s} {len(m.faces):6d} triangles  {m.bounds.round(0).tolist()}")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "robot.glb").write_bytes(scene.export(file_type="glb"))

    def mm(T):
        T = T.copy()
        T[:3, 3] *= 1e3
        return T[:3].round(6).ravel().tolist()

    (OUT / "robot.json").write_text(json.dumps(dict(
        headZ=HEAD_Z * 1e3, horns=[mm(T_bd @ origin(J[f"stewart_{i}"])) for i in range(1, 7)],
        antennas=dict(right=mm(head_inv @ origin(J["right_antenna"])), left=mm(head_inv @ origin(J["left_antenna"]))),
        source=f"reachy_mini {reachy_mini.__version__ if hasattr(reachy_mini, '__version__') else ''}".strip())))


if __name__ == "__main__":
    main()
