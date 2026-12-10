"""Downloadable reports: CSV and a self-contained printable HTML page."""
from __future__ import annotations

import base64
import csv
import html
import io
from pathlib import Path

from app.core.config import ROOT

CSV_COLS = ["seq", "time_s", "valid", "risk", "speed_kmh", "speed_provenance", "recommended_kmh", "is_fallback",
            "point_speed_kmh", "clear_distance_m", "clear_distance_lower_m", "stopping_distance_m",
            "curve_radius_m", "curve_radius_lower_m", "limiting", "confidence", "light", "reasons"]


def to_csv(frames: list[dict]) -> str:
    """Unknown values are empty cells, never zero."""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(CSV_COLS)
    r1 = lambda x: "" if x is None else round(x, 2)
    for f in frames:
        r = f["result"]
        w.writerow([f["seq"], round(r["time_s"], 3), r["valid"], r["risk"], r1(r["speed"]["value"]), r["speed"]["provenance"],
                    r1(r["recommended_speed"]["value"]), r["is_fallback"], r1(r["point_speed"]["value"]),
                    r1(r["clear_distance"]["value"]), r1(r["clear_distance"]["lower"]), r1(r["stopping_distance"]["value"]),
                    r1(r["curve_radius"]["value"]), r1(r["curve_radius"]["lower"]), r["limiting"],
                    r1(r["confidence"]["value"]), r["light"], " ".join(r["reasons"])])
    return buf.getvalue()


def _chart(frames: list[dict]) -> str:
    W, H, L, B = 760, 220, 44, 26
    rs = [f["result"] for f in frames]
    t0, t1 = rs[0]["time_s"], max(rs[-1]["time_s"], rs[0]["time_s"] + 1e-3)
    vals = [v for r in rs for v in (r["recommended_speed"]["value"], r["speed"]["value"]) if v is not None]
    top = max(20, 20 * (int(max(vals, default=0) // 20) + 1))
    X = lambda t: L + (t - t0) / (t1 - t0) * (W - L - 10)
    Y = lambda v: 8 + (1 - v / top) * (H - B - 8)

    def line(key: str, style: str) -> str:
        segs, cur = [], []
        for r in rs:
            v = r[key]["value"]
            if v is None:
                segs.append(cur)
                cur = []
            else:
                cur.append(f"{X(r['time_s']):.1f},{Y(v):.1f}")
        return "".join(f'<polyline points="{" ".join(s)}" fill="none" {style}/>' for s in segs + [cur] if s)

    grid = "".join(f'<line x1="{L}" x2="{W - 10}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#d8d2c4"/>'
                   f'<text x="{L - 6}" y="{Y(v) + 4:.1f}" text-anchor="end">{v}</text>' for v in range(0, top + 1, 20))
    return (f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="Speed over time">{grid}'
            + line("recommended_speed", 'stroke="#0F4A43" stroke-width="2"')
            + line("speed", 'stroke="#B9770E" stroke-width="2" stroke-dasharray="6 4"')
            + f'<text x="{L}" y="{H - 6}">{t0:.1f} s</text><text x="{W - 10}" y="{H - 6}" text-anchor="end">{t1:.1f} s</text></svg>')


def to_html(a: dict, frames: list[dict], folder: Path) -> str:
    e = lambda x: html.escape(str(x))
    num = lambda x, u="": "not available" if x is None else f"{x:.0f}{u}"
    s, req = a["summary"] or {}, a["request"]
    st = req["settings"]
    logo_file = ROOT / "brand" / "logo.svg"
    logo = logo_file.read_text(encoding="utf-8") if logo_file.exists() else "SIGHTLINE"
    src = {"none": "No vehicle speed was supplied, so risk was not assessed.",
           "simulated": f"Simulation mode: a hypothetical speed of {num(req.get('simulated_speed_kmh'))} km/h was entered by the user.",
           "log": "Vehicle speed comes from a log file supplied with the video."}[req["speed_source"]]
    body = []
    if frames and s.get("worst_seq") is not None:
        f = frames[s["worst_seq"]]
        img = folder / f"{f['seq']:06d}.jpg"
        if img.exists():
            b64 = base64.b64encode(img.read_bytes()).decode()
            r = f["result"]
            body.append(f'<h2>Highest-risk frame, {r["time_s"]:.1f} s</h2><img src="data:image/jpeg;base64,{b64}" alt="Road frame">'
                        f'<p>{e(r["risk_text"])} Clear distance is estimated at {num(r["clear_distance"]["value"], " m")} and '
                        f'credited at {num(r["clear_distance"]["lower"], " m")} after the uncertainty margin.</p>')
    if len(frames) > 1:
        body.append("<h2>Speed over time, km/h</h2>" + _chart(frames)
                    + "<p>Solid: recommended. Dashed: vehicle speed input. Gaps mean no value.</p>")
    table = lambda d: "".join(f"<tr><td>{e(k.capitalize())}</td><td>{v}</td></tr>" for k, v in (d or {}).items())
    assume = "".join(f"<tr><td>{e(k.replace('_', ' '))}</td><td>{e('not set' if v is None else v)}</td></tr>" for k, v in st.items())
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>SIGHTLINE report: {e(a["name"])}</title>
<style>body{{font:15px/1.5 Overpass,"Segoe UI",sans-serif;color:#23292b;background:#f4f1ea;max-width:820px;margin:40px auto;padding:0 24px}}
header{{border-bottom:1px solid #23292b;padding-bottom:18px}}header svg{{height:40px;width:auto}}h1{{font-size:24px;margin:26px 0 4px}}
h2{{font-size:17px;margin:30px 0 8px}}img{{width:100%;border:1px solid #cfc8b8}}table{{border-collapse:collapse;width:100%}}
td{{border-top:1px solid #d8d2c4;padding:5px 0}}td+td{{text-align:right;font-variant-numeric:tabular-nums}}svg text{{font-size:11px;fill:#5b6260}}
.cols{{display:grid;grid-template-columns:1fr 1fr;gap:32px}}@media print{{body{{background:none;margin:0}}}}</style>
<header>{logo}</header><h1>{e(a["name"])}</h1><p>Analysed {e(a["created"])}. Status: {e(a["status"])}. {e(a["error"] or "")}</p>
<p>{e(src)}</p>
<table><tr><td>Frames analysed</td><td>{s.get("frames", 0)}</td></tr><tr><td>Frames with enough evidence</td><td>{s.get("valid_frames", 0)}</td></tr>
<tr><td>Median recommended speed</td><td>{num(s.get("median_recommended_kmh"), " km/h")}</td></tr>
<tr><td>Lowest recommended speed, fallbacks included</td><td>{num(s.get("min_recommended_kmh"), " km/h")}</td></tr>
<tr><td>Median credited sight distance</td><td>{num(s.get("median_lower_distance_m"), " m")}</td></tr></table>
{"".join(body)}<div class="cols"><div><h2>Frames by risk</h2><table>{table(s.get("risk_counts"))}</table></div>
<div><h2>Limiting factor</h2><table>{table(s.get("limiting_counts"))}</table></div></div>
<h2>Assumptions used</h2><table>{assume}</table>
<h2>Limits of this report</h2><p>SIGHTLINE is a research prototype. Distances are estimates from one camera and a flat-road model.
Friction is an assumption, never a measurement. The uncertainty margin was checked on KITTI recordings from Germany and has not
been validated on Indian roads. Do not use this report to set speed limits or to drive.</p></html>"""
