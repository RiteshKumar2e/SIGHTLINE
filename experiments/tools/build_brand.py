"""Generate every SIGHTLINE logo file from one geometric definition.

Symbol: a 90 degree road bend (annulus r=24..48 about (56,56) on a 64 grid) cut by the sight
line, the straight chord from mid-road at entry to mid-road at exit that just touches the
inside edge. This is the standard construction for sight distance on a horizontal curve.

    python experiments/tools/build_brand.py     (needs fonttools, brotli, playwright for the PNG)
"""
from __future__ import annotations

import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "brand"
TEAL, GRAPHITE, AMBER, PAPER, MINT = "#0F4A43", "#23292B", "#B9770E", "#F4F1EA", "#8FBFB3"


def symbol_paths(cut: float = 4.2) -> tuple[str, str]:
    """Outer road piece and the two inner pieces, with a gap of width `cut` along the chord."""
    c, r1, r2 = 60.0, 27.0, 56.0
    # chord x + y = k, tangent to the inner circle: distance from centre = r1 + cut/2 to its axis
    def hit(r, dist):
        """Points where the line at perpendicular distance `dist` from the centre meets radius r."""
        a = math.acos(min(1, dist / r))
        p = lambda t: (c + r * math.cos(t), c + r * math.sin(t))
        return p(math.pi * 1.25 - a), p(math.pi * 1.25 + a)
    f = lambda p: f"{p[0]:.3f} {p[1]:.3f}"
    far, near = r1 + cut, r1   # gap lies between these two parallel lines
    # line at distance d from the centre: (c - x) + (c - y) = d sqrt2, so on y = c: x = c - d sqrt2
    xo, xi = c - far * math.sqrt(2), c - near * math.sqrt(2)
    outer = (f"M{c - r2:.3f} {c} A{r2} {r2} 0 0 1 {c} {c - r2:.3f} L{c} {xo:.3f} L{xo:.3f} {c} Z")
    t = (c - r1 * math.cos(math.pi / 4),) * 2  # tangent point
    inner = (f"M{xi:.3f} {c} L{f(t)} A{r1} {r1} 0 0 0 {c - r1:.3f} {c} Z "
             f"M{c} {xi:.3f} L{f(t)} A{r1} {r1} 0 0 1 {c} {c - r1:.3f} Z")
    return outer, inner


def wordmark(x: float, baseline: float, size: float, tracking: float) -> tuple[str, float]:
    """SIGHTLINE outlined from Overpass Bold (SIL OFL 1.1), so no font is needed to view it."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.ttLib import TTFont
    ft = TTFont(ROOT / "frontend/node_modules/@fontsource/overpass/files/overpass-latin-700-normal.woff2")
    gs, cmap, s = ft.getGlyphSet(), ft.getBestCmap(), size / ft["head"].unitsPerEm
    parts = []
    for ch in "SIGHTLINE":
        g = gs[cmap[ord(ch)]]
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
        g.draw(TransformPen(pen, (s, 0, 0, -s, x, baseline)))
        parts.append(pen.getCommands())
        x += g.width * s + tracking
    return " ".join(parts), x - tracking


def svg(w, h, body, title="SIGHTLINE"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" role="img" aria-label="{title}">\n'
            f"  <title>{title}</title>\n{body}\n</svg>\n")


def lockup(c_outer, c_inner, c_word) -> str:
    o, i = symbol_paths()
    word, end = wordmark(80, 46.6, 41, 3.0)
    return svg(round(end + 4), 64, f'  <path fill="{c_outer}" d="{o}"/>\n  <path fill="{c_inner}" d="{i}"/>\n'
                                   f'  <path fill="{c_word}" d="{word}"/>')


def symbol(c_outer, c_inner, cut=4.2) -> str:
    o, i = symbol_paths(cut)
    return svg(64, 64, f'  <path fill="{c_outer}" d="{o}"/>\n  <path fill="{c_inner}" d="{i}"/>')


CONCEPTS = {
    "concept-a-chord": symbol(TEAL, AMBER),
    "concept-b-receding-s": svg(64, 64, f'''  <path fill="{TEAL}" d="M6 60 H30 C32 46 58 44 56 30 C54 18 36 20 37 6 H33 C30 22 42 24 40 32 C37 42 10 42 6 60 Z"/>
  <path fill="{AMBER}" d="M4 12 H26 V15.5 H4 Z M44 12 H60 V15.5 H44 Z"/>'''),
    "concept-c-aperture": svg(64, 64, f'''  <path fill="{TEAL}" fill-rule="evenodd" d="M32 4 A28 28 0 1 1 32 60 A28 28 0 1 1 32 4 Z M29.5 24 H34.5 L46 53.5 A26 26 0 0 1 18 53.5 Z"/>
  <path fill="{AMBER}" d="M10 22 H54 V25 H10 Z"/>'''),
}


def main():
    (OUT / "concepts").mkdir(parents=True, exist_ok=True)
    for k, v in CONCEPTS.items():
        (OUT / "concepts" / f"{k}.svg").write_text(v)
    files = {
        "logo.svg": lockup(TEAL, AMBER, GRAPHITE),
        "logo-light.svg": lockup(TEAL, AMBER, GRAPHITE),        # for light backgrounds
        "logo-dark.svg": lockup(MINT, "#D9A441", PAPER),        # for dark backgrounds
        "logo-symbol.svg": symbol(TEAL, AMBER),
        "logo-symbol-dark.svg": symbol(MINT, "#D9A441"),
        "logo-monochrome.svg": lockup("#000000", "#000000", "#000000"),
        "logo-monochrome-white.svg": lockup("#FFFFFF", "#FFFFFF", "#FFFFFF"),
        "favicon.svg": symbol(TEAL, AMBER, cut=6.0),            # wider gap survives 16 px
    }
    pub = ROOT / "frontend/public/brand"
    pub.mkdir(parents=True, exist_ok=True)
    for k, v in files.items():
        (OUT / k).write_text(v)
        (pub / k).write_text(v)
    # the React logo components draw the same paths, coloured from CSS variables
    o, i = symbol_paths()
    word, end = wordmark(80, 46.6, 41, 3.0)
    (ROOT / "frontend/src/components/logoArtwork.ts").write_text(
        "// Generated by experiments/tools/build_brand.py. Do not edit.\n"
        f'export const OUTER = "{o}";\nexport const INNER = "{i}";\nexport const WORDMARK = "{word}";\n'
        f"export const LOGO_WIDTH = {round(end + 4)};\n")
    (ROOT / "frontend/public/favicon.svg").write_text(files["favicon.svg"])
    preview(files)


def preview(files):
    from playwright.sync_api import sync_playwright
    img = lambda p, h, extra="": f'<img src="{(OUT / p).as_uri()}" style="height:{h}px;{extra}">'
    con = "".join(f'<td style="padding:18px 34px">{img(f"concepts/{k}.svg", 120)}<br><br>{img(f"concepts/{k}.svg", 48)} '
                  f'&nbsp; {img(f"concepts/{k}.svg", 24)} &nbsp; {img(f"concepts/{k}.svg", 16)}</td>' for k in CONCEPTS)
    html = f'''<body style="margin:0;background:{PAPER};width:1400px;font-family:sans-serif">
    <div id=p style="width:1400px"><div style="padding:70px 80px">{img("logo.svg", 150)}</div>
    <div style="background:#1B2022;padding:50px 80px">{img("logo-dark.svg", 90)} <span style="display:inline-block;width:120px"></span>{img("logo-monochrome-white.svg", 60)}</div>
    <div style="background:#fff;padding:50px 80px">{img("logo-monochrome.svg", 60)}<span style="display:inline-block;width:100px"></span>
    {img("logo-symbol.svg", 96)} &nbsp;&nbsp; {img("logo-symbol.svg", 48)} &nbsp;&nbsp; {img("favicon.svg", 32)} &nbsp;&nbsp; {img("favicon.svg", 16)}</div></div>
    <table id=c>{con}</table></body>'''
    tmp = OUT / "_preview.html"
    tmp.write_text(html)
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport=dict(width=1400, height=1000), device_scale_factor=1)
        pg.goto(tmp.as_uri())
        pg.locator("#p").screenshot(path=str(OUT / "logo-preview.png"))
        pg.locator("#c").screenshot(path=str(OUT / "concepts" / "comparison.png"))
        b.close()
    tmp.unlink()


if __name__ == "__main__":
    main()
