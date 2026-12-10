"""All KITTI results in docs/EXPERIMENTS.md.

    first_test  version 1 (fixed horizon) on "held_out", calibrated leave-one-recording-out. It failed its
                target and exposed a camera-pitch problem.
    confirm     the shipped version on "confirm", calibrated on every earlier recording. Run once.


    python experiments/evaluate.py                writes experiments/results/kitti.json
    python experiments/evaluate.py --calibrate    writes the margin used by the application
"""
from __future__ import annotations

import json
import math
import pickle
from statistics import NormalDist

import numpy as np

from common import CACHE, RANGE_LIMIT, RESULTS, ROOT
from estimates import FULL, Config, informative, is_junction, kappa_scores, rows, scores
from app.core.units import G
from app.safety_engine.friction import SCENARIOS
from app.safety_engine.stopping import max_speed_for_distance, stopping_distance
from app.uncertainty.conformal import conformal_quantile

IRC, TR, STAND, CEIL = SCENARIOS["irc66"], 2.5, 5.0, 80 / 3.6
speed = lambda d: min(CEIL, max_speed_for_distance(max(d, 0), TR, IRC, margin=STAND)) * 3.6

# each method maps (estimate, reference) to a score and (estimate, margin) to a credited distance
METHODS = {
    "inverse distance (ours)": (lambda e, t: 1 / t - 1 / e, lambda e, q: 1 / (1 / e + max(q, 0))),
    "distance, additive": (lambda e, t: e - t, lambda e, q: max(e - max(q, 0), 0.1)),
    "distance, relative": (lambda e, t: math.log(e / t), lambda e, q: e * math.exp(-max(q, 0))),
}


def credited(est, ref, drives, method, alpha, cal=None):
    """Credited distances. Margins come from `cal` (estimates, references) or leave-one-recording-out."""
    if cal is not None:
        n = len(est)
        both = credited(np.r_[est, cal[0]], np.r_[ref, cal[1]], np.r_[np.full(n, "test"), np.full(len(cal[0]), "cal")], method, alpha)
        return both[:n]
    out = np.zeros(len(est))
    for d in np.unique(drives):
        tr, te = drives != d, drives == d
        if method == "none":
            out[te] = est[te]
        elif method == "fixed 20 % cut":
            out[te] = 0.8 * est[te]
        elif method == "Gaussian, inverse distance":
            s = 1 / ref[tr] - 1 / est[tr]
            q = s.mean() + NormalDist().inv_cdf(1 - alpha) * s.std(ddof=1)
            out[te] = [1 / (1 / e + max(q, 0)) for e in est[te]]
        else:
            f, g = METHODS[method]
            q = conformal_quantile([f(e, t) for e, t in zip(est[tr], ref[tr])], alpha)
            out[te] = [g(e, q) for e in est[te]]
    return out


def table(rs):
    use = [r for r in rs if informative(r)]
    return np.array([1 / r.rho for r in use]), np.array([r.ref.d for r in use]), np.array([r.drive for r in use]), use


def boot_ci(hit, drives, n=2000):
    """95 % interval from resampling whole drives, the unit that is actually independent."""
    rng, u = np.random.default_rng(0), np.unique(drives)
    by = {d: hit[drives == d] for d in u}
    m = [np.concatenate([by[d] for d in rng.choice(u, len(u))]).mean() for _ in range(n)]
    return [round(float(x), 3) for x in np.quantile(m, [0.025, 0.975])]


def domains(est, ref, dr, use, cal=None):
    out = []
    for a in (0.05, 0.1, 0.2):
        for m in ["none", "fixed 20 % cut", "Gaussian, inverse distance", *METHODS]:
            if a != 0.1 and m in ("none", "fixed 20 % cut"):
                continue
            c = credited(est, ref, dr, m, a, cal)
            hit = c <= ref + 1e-9
            per = [hit[dr == d].mean() for d in np.unique(dr)]
            out.append(dict(
                alpha=a, method=m, coverage=round(float(hit.mean()), 3), ci=boot_ci(hit, dr), worst_drive=round(min(per), 3),
                median_credit_m=round(float(np.median(c)), 1), mean_speed_kmh=round(float(np.mean([speed(x) for x in c])), 1),
                mean_speed_clear_kmh=round(float(np.mean([speed(x) for x, r in zip(c, use) if r.ref.censored])), 1),
                max_credit_m=round(float(c.max()), 1),
                coverage_by_estimate={k: [round(float(hit[s].mean()), 3), int(s.sum())] for k, s in
                                      {"<25 m": est < 25, "25-45 m": (est >= 25) & (est < 45), ">45 m": est >= 45}.items() if s.any()}))
    return out


def describe(rs, use):
    return dict(recordings=sorted(set(r.drive for r in rs)), frames=len(rs), informative=len(use),
                no_estimate=sum(r.rho is None for r in rs), exact_reference=sum(not r.ref.censored for r in use),
                clear_to_70m=sum(r.ref.censored for r in use),
                by_category={c: sum(r.frame.category == c for r in use) for c in ("road", "residential", "city")})


OURS = "inverse distance (ours)"
DEVELOPMENT = ("design", "held_out")


def main():
    res = {}
    v1 = rows(Config("v1", horizon="fixed", depth=True), "held_out")
    e, t, d, u = table(v1)
    res["first_test"] = dict(data=describe(v1, u), domains=domains(e, t, d, u))

    dev, conf = rows(FULL, *DEVELOPMENT), rows(FULL, "confirm")
    ce, ct, _, cu = table(dev)
    est, ref, dr, use = table(conf)
    cal = (ce, ct)
    res["confirm"] = dict(calibration=describe(dev, cu), data=describe(conf, use), domains=domains(est, ref, dr, use, cal))
    c10 = credited(est, ref, dr, OURS, 0.1, cal)
    res["confirm"]["per_recording"] = {k: [round(float((c10 <= ref)[dr == k].mean()), 3), int((dr == k).sum())] for k in np.unique(dr)}

    res["ablation"] = []
    for cfg in (FULL, Config("no far crop", far_crop=False), Config("no object detector", detector=False),
                Config("with depth cross-check", depth=True), Config("straight corridor", curved=False),
                Config("fixed horizon", horizon="fixed"), Config("per-frame horizon", horizon="frame")):
        rs, cs = (conf, dev) if cfg is FULL else (rows(cfg, "confirm"), rows(cfg, *DEVELOPMENT))
        e, t, d, us = table(rs)
        ke, kt, _, _ = table(cs)
        c = credited(e, t, d, OURS, 0.1, (ke, kt))
        s = 1e3 * np.array([r.height * (1 / r.ref.d - r.rho) for r in us])
        exact = np.array([not r.ref.censored for r in us])
        res["ablation"].append(dict(
            config=cfg.name, no_estimate=sum(r.rho is None for r in rs), q90_mrad=round(float(np.quantile(s, 0.9)), 2),
            overestimate_20pct=round(float((e > 1.2 * t).mean()), 3), abs_err_m=round(float(np.median(np.abs(e - t)[exact])), 2),
            coverage=round(float((c <= t).mean()), 3), median_credit_m=round(float(np.median(c)), 1)))

    def in_path(rs):
        near = [r for r in rs if r.ref.kind == "obstacle" and r.ref.d < 40]
        seen = [r for r in near if r.rho is None or 1 / r.rho <= 1.2 * r.ref.d]
        return dict(frames=len(near), recognised=round(len(seen) / max(len(near), 1), 3))
    res["obstacle_within_40m"] = in_path(conf)

    ks, _ = kappa_scores(conf)
    kcal, _ = kappa_scores(dev)
    kuse = [r for r in conf if r.kappa is not None and r.ref.kappa is not None and r.ref.speed > 3]
    err = np.array([r.kappa - r.ref.kappa for r in kuse if not is_junction(r)])
    bends = [r for r in kuse if not is_junction(r) and abs(r.ref.kappa) > 1 / 300]
    res["curvature"] = dict(
        frames=len(ks), junctions_excluded=sum(map(is_junction, kuse)), no_fit=sum(r.kappa is None for r in conf),
        median_abs_err_per_km=round(float(np.median(np.abs(err)) * 1e3), 2),
        coverage_alpha_0_1=round(float((ks <= max(conformal_quantile(kcal, 0.1), 0)).mean()), 3), bends_under_300m=len(bends),
        bend_median_ratio=round(float(np.median([abs(r.kappa) / abs(r.ref.kappa) for r in bends])), 2) if bends else None)

    # risk against the driver's true GPS speed, sight-distance constraint only
    v = np.array([r.ref.speed * 3.6 for r in use])
    v_ref = np.array([speed(x) for x in ref])
    unsafe, moving = v > v_ref + 1e-9, v > 5
    # "clear to 70 m" cannot label speeds above the 70 m safe speed, so those frames are dropped
    lab = moving & ~(np.array([r.ref.censored for r in use]) & unsafe)
    res["risk"] = dict(frames=int(lab.sum()), unsafe=int((unsafe & lab).sum()), dropped_unlabelled=int((moving & ~lab).sum()), methods=[])
    advice = {"fixed limit 50 km/h": np.full(len(v), 50.0), "fixed limit 80 km/h": np.full(len(v), 80.0),
              "vision, no margin": np.array([speed(x) for x in est])}
    for a in (0.1, 0.2):
        advice[f"SIGHTLINE, alpha {a}"] = np.array([speed(x) for x in credited(est, ref, dr, OURS, a, cal)])
    for name, adv in advice.items():
        warn = v > adv
        res["risk"]["methods"].append(dict(
            method=name, detected=round(float(warn[lab & unsafe].mean()), 3), missed=int((~warn & lab & unsafe).sum()),
            false_alarm=round(float(warn[lab & ~unsafe].mean()), 3), advice_above_reference=round(float((adv > v_ref + 0.5).mean()), 3),
            mean_advice_minus_reference_kmh=round(float((adv - v_ref).mean()), 1)))

    # 5. sensitivity of the maths, no data involved
    h, base = 1.3, 50.0
    rho = 1 / base
    res["sensitivity"] = dict(
        base_distance_m=base, camera_height_m=h,
        pitch_deg={str(p): round(1 / max(rho + math.radians(p) / h, 1e-9), 1) if rho + math.radians(p) / h > 0 else None
                   for p in (-1, -0.5, -0.25, 0, 0.25, 0.5, 1)},
        height_error={f"{e:+.0%}": round(base * (1 + e), 1) for e in (-0.1, 0.1)},
        speed_kmh_by_mu={str(m): round(speed_mu(base, m), 1) for m in (0.2, 0.25, 0.35, 0.5, 0.7)},
        speed_kmh_by_reaction={str(t): round(max_speed_for_distance(base, t, IRC, margin=STAND) * 3.6, 1) for t in (1.0, 1.5, 2.0, 2.5, 3.0)},
        speed_kmh_by_grade={f"{g:+.0%}": round(max_speed_for_distance(base, TR, IRC, g, STAND) * 3.6, 1) for g in (-0.1, -0.06, 0, 0.06)})

    # 6. latency from the cache run
    ms = np.array([pickle.loads(p.read_bytes())["ms"] for p in sorted(CACHE.glob("*.pkl"))])
    res["latency_ms_median"] = dict(zip(("road_two_pass", "road_one_pass", "objects", "depth"), np.median(ms, 0).round(0).tolist()))

    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "kitti.json").write_text(json.dumps(res, indent=1))

    print(json.dumps(res, indent=1))


def calibrate():
    """Writes the margin the application uses. Run after the confirmation result is on disk.

    That result showed the development margin does not carry over to new recordings, so the shipped margin is
    taken from every recording, confirmation ones included. It has not been tested on anything since.
    """
    c = next(d for d in json.loads((RESULTS / "kitti.json").read_text())["confirm"]["domains"] if d["method"] == OURS and d["alpha"] == 0.1)
    listed = lambda rs: dict(scores_theta_rad=[round(float(x), 6) for x in np.sort(scores(rs)[0])],
                             scores_kappa_per_m=[round(float(x), 7) for x in np.sort(kappa_scores(rs)[0])])
    full, fast = rows(FULL, *DEVELOPMENT, "confirm"), rows(Config("fast", far_crop=False), *DEVELOPMENT, "confirm")
    out = dict(source=f"KITTI raw, {len(set(scores(full)[1]))} recordings, LiDAR and GPS/IMU reference",
               check=dict(target=0.9, held=c["coverage"], low=c["ci"][0], high=c["ci"][1]), **listed(full), fast=listed(fast))
    (ROOT / "backend/src/config/calibration.json").write_text(json.dumps(out))


def speed_mu(d, mu):
    from app.safety_engine.friction import resolve
    return max_speed_for_distance(d, TR, resolve("custom", mu), margin=STAND) * 3.6


if __name__ == "__main__":
    import sys
    calibrate() if "--calibrate" in sys.argv else main()
