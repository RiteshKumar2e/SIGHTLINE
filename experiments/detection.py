"""Object detection against the KITTI tracklets, for the full and the fast detector.

    python experiments/tools/fetch_kitti_labels.py
    python experiments/detection.py           writes experiments/results/detection.json

Rules, fixed before the first run:
- A label is the image outline of its 3D box. It counts when it is 25 px high or more, fully visible or partly hidden,
  not cut by the picture edge, and not farther than 50 m. Other labels are ignored: finding them is neither right nor wrong.
- A detection is right when its overlap with an unused label of its group is 0.5 or more. The outline of a 3D box is
  looser than a drawn box, so this is strict. A cyclist is found when a person or a two-wheeler overlaps by 0.3.
- Detections under 25 px are not counted. KITTI leaves some objects without a label, so precision is a lower bound.
- The published networks and the product threshold of 0.35 are used as they are. Nothing is tuned here.
"""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from collections import defaultdict

import cv2
import numpy as np

from common import KITTI, RESULTS, ROOT, frames
from app.perception.models import YoloxTiny, _session

GROUP = {"Car": "vehicle", "Van": "vehicle", "Truck": "vehicle", "Tram": "vehicle", "Pedestrian": "person",
         "Person (sitting)": "person", "Cyclist": "cyclist"}
FINDS = {"vehicle": {"car", "truck", "bus"}, "person": {"person"}, "cyclist": {"person", "bicycle", "motorcycle"}}
MIN_PX, MAX_M = 25, 50


def projection(date):
    def read(name):
        out = {}
        for line in (KITTI / date / name).read_text().splitlines():
            k, _, v = line.partition(":")
            try:
                out[k] = np.array([float(x) for x in v.split()])
            except ValueError:
                pass
        return out
    v, c = read("calib_velo_to_cam.txt"), read("calib_cam_to_cam.txt")
    tr, r0 = np.eye(4), np.eye(4)
    tr[:3, :3], tr[:3, 3], r0[:3, :3] = v["R"].reshape(3, 3), v["T"], c["R_rect_00"].reshape(3, 3)
    return c["P_rect_02"].reshape(3, 4) @ r0 @ tr


def labels(folder, P, size):
    """frame number -> [(type, box, distance, counts)]"""
    out, (w, h) = defaultdict(list), size
    root = ET.parse(folder / "tracklet_labels.xml").getroot()
    for item in root.find("tracklets").findall("item"):
        kind = item.findtext("objectType")
        hh, ww, ll = (float(item.findtext(k)) for k in ("h", "w", "l"))
        corners = np.array([[x, y, z] for x in (-ll / 2, ll / 2) for y in (-ww / 2, ww / 2) for z in (0, hh)])
        first = int(item.findtext("first_frame"))
        for i, p in enumerate(item.find("poses").findall("item")):
            x, y, z, rz = (float(p.findtext(k)) for k in ("tx", "ty", "tz", "rz"))
            R = np.array([[np.cos(rz), -np.sin(rz), 0], [np.sin(rz), np.cos(rz), 0], [0, 0, 1]])
            q = P @ np.c_[corners @ R.T + [x, y, z], np.ones(8)].T
            if (q[2] < 0.5).any():
                continue
            u, v = q[0] / q[2], q[1] / q[2]
            box = np.array([u.min(), v.min(), u.max(), v.max()])
            clipped = np.clip(box, 0, [w, h, w, h])
            if (clipped[2:] - clipped[:2] < 2).any():
                continue
            cut = np.abs(box - clipped).max() > 2
            hidden = int(p.findtext("occlusion"))  # 0 visible, 1 partly, 2 fully hidden
            dist = float(np.hypot(x, y))
            ok = kind in GROUP and not cut and hidden in (0, 1) and clipped[3] - clipped[1] >= MIN_PX and dist <= MAX_M
            out[first + i].append((kind, clipped, dist, ok))
    return out


def iou(a, b):
    i = np.clip(np.minimum(a[2:], b[2:]) - np.maximum(a[:2], b[:2]), 0, None).prod()
    return i / ((a[2:] - a[:2]).prod() + (b[2:] - b[:2]).prod() - i)


def score(dets, labs, tally, near):
    for g, finds in FINDS.items():
        want = [l for l in labs if l[3] and GROUP[l[0]] == g]
        rest = [l for l in labs if not (l[3] and GROUP.get(l[0]) == g)]
        need, used = 0.3 if g == "cyclist" else 0.5, set()
        for d in sorted((d for d in dets if d[0] in finds), key=lambda d: -d[1]):
            best = max(((iou(d[2], l[1]), i) for i, l in enumerate(want) if i not in used), default=(0, -1))
            if best[0] >= need:
                used.add(best[1])
            elif g != "cyclist" and d[2][3] - d[2][1] >= MIN_PX and not any(
                    iou(d[2], l[1]) >= 0.3 for l in rest):
                tally[g][1] += 1
        tally[g][0] += len(used)
        tally[g][2] += len(want) - len(used)
        for i, l in enumerate(want):
            band = "0 to 20 m" if l[2] <= 20 else "20 to 35 m" if l[2] <= 35 else "35 to 50 m"
            near[g][band][0] += i in used
            near[g][band][1] += 1


def main():
    folder = ROOT / "backend" / "models"
    full, fast = YoloxTiny(folder), YoloxTiny(folder)
    fast.s = _session(folder / "yolox_nano.onnx", 0, "cpu")
    out, done, per = {}, [f for f in frames() if (KITTI / f.drive / "tracklet_labels.xml").exists()], {}
    nets = {"full, yolox tiny": full, "fast, yolox nano": fast}
    tally = {n: defaultdict(lambda: [0, 0, 0]) for n in nets}
    near = {n: defaultdict(lambda: defaultdict(lambda: [0, 0])) for n in nets}
    for f in done:
        im = cv2.imread(str(f.image))
        if f.drive not in per:
            per[f.drive] = labels(KITTI / f.drive, projection(f.drive[:10]), (im.shape[1], im.shape[0]))
        for n, net in nets.items():
            d = [(x.label, x.score, np.array(x.box, float)) for x in net(im)]
            score(d, per[f.drive][f.index], tally[n], near[n])
    for n in nets:
        out[n] = {g: dict(labels=tp + fn, found=tp, recall=round(tp / max(tp + fn, 1), 3),
                          wrong=None if g == "cyclist" else fp, precision=None if g == "cyclist" else round(tp / max(tp + fp, 1), 3),
                          recall_by_distance={b: dict(labels=c, recall=round(k / c, 3)) for b, (k, c) in sorted(near[n][g].items())})
                  for g, (tp, fp, fn) in tally[n].items()}
    res = dict(recordings=len(per), frames=len(done), threshold=0.35, networks=out)
    (RESULTS / "detection.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
