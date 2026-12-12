"""Draw the site's illustrations and placeholder portraits as SVG files in portfolio/site/img/.

    python -m portfolio.tools.make_art

Everything here is original artwork drawn from code: simple geometric scenes in the site's palette, no traced
photos or logos. Candidate "portraits" are deliberately placeholders (initials in the candidate's colour) for
Anthony to replace with photos he has the rights to; see site/img/README.md.
"""
from __future__ import annotations

import json
import random
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
IMG = HERE / "site" / "img"
INK, RED, SKY, LAKE, PAPER = "#121212", "#c8102e", "#b3ddf2", "#7fb6d9", "#f5f5f3"
SLOT = {"GIANNOULIAS": "#1f5fa8", "MENDOZA": "#e07b28", "JOHNSON": "#2a8a7e", "WILSON": "#c99a14",
        "PAPPAS": "#b5487e", "QUIGLEY": "#4f8a2e", "KELLY": "#6a56b3"}


def star6(cx, cy, r, fill):
    """The six-pointed star from Chicago's municipal flag."""
    import math
    pts = []
    for i in range(12):
        rr = r if i % 2 == 0 else r * 0.5
        a = math.pi / 2 + i * math.pi / 6
        pts.append(f"{cx + rr * math.cos(a):.1f},{cy - rr * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'


def windows(x, y, w, h, cols, rows, fill="#f5f5f3", op=0.55, rng=None):
    out = []
    cw, ch = w / cols, h / rows
    for i in range(cols):
        for j in range(rows):
            if rng and rng.random() < 0.35:
                continue
            out.append(f'<rect x="{x + i * cw + cw * 0.25:.1f}" y="{y + j * ch + ch * 0.3:.1f}" width="{cw * 0.5:.1f}" '
                       f'height="{ch * 0.4:.1f}" fill="{fill}" opacity="{op}"/>')
    return "".join(out)


def skyline() -> str:
    rng = random.Random(7)
    W, H = 1200, 300
    g = []
    g.append(f'<rect width="{W}" height="{H}" fill="{PAPER}"/>')
    # flag bands and stars, as a sky motif
    g.append(f'<rect y="58" width="{W}" height="16" fill="{SKY}"/>')
    for i, x in enumerate([980, 1030, 1080, 1130]):
        g.append(star6(x, 32, 15, RED))
    # far buildings
    x = 0
    while x < W:
        w = rng.randint(30, 70); h = rng.randint(60, 120)
        g.append(f'<rect x="{x}" y="{H - 70 - h}" width="{w}" height="{h}" fill="#c9c9c4"/>')
        x += w + rng.randint(2, 10)
    # landmark towers (stylised, ink)
    def tower(x, w, h, tiers=(), antennas=0, xbrace=False, crown=None):
        base = H - 70
        parts = [f'<rect x="{x}" y="{base - h}" width="{w}" height="{h}" fill="{INK}"/>']
        for (tw, th) in tiers:
            parts.append(f'<rect x="{x + (w - tw) / 2}" y="{base - h - th}" width="{tw}" height="{th}" fill="{INK}"/>')
        top = base - h - sum(t[1] for t in tiers)
        for a in range(antennas):
            ax = x + w * (0.3 + 0.4 * a / max(1, antennas - 1)) if antennas > 1 else x + w / 2
            parts.append(f'<rect x="{ax - 1.5}" y="{top - 46}" width="3" height="46" fill="{INK}"/>')
        if xbrace:
            for k in range(5):
                yy = base - h + k * h / 5
                parts.append(f'<path d="M{x} {yy} L{x + w} {yy + h / 5} M{x + w} {yy} L{x} {yy + h / 5}" stroke="{PAPER}" stroke-width="1.4" opacity="0.5"/>')
        if crown == "dome":
            parts.append(f'<path d="M{x} {base - h} Q{x + w / 2} {base - h - w * 0.8} {x + w} {base - h}Z" fill="{INK}"/>')
        parts.append(windows(x + 4, base - h + 8, w - 8, h - 16, max(2, w // 9), max(3, h // 14), rng=rng))
        return "".join(parts)
    g.append(tower(120, 54, 120))
    g.append(tower(185, 44, 150, crown="dome"))
    g.append(tower(250, 70, 175, tiers=((50, 30),)))
    # the tallest: stepped tubes with two antennas
    g.append(tower(345, 72, 170, tiers=((56, 40), (38, 30)), antennas=2))
    g.append(tower(440, 46, 140))
    # twin "corncob" towers by the river
    for cx in (510, 552):
        g.append(f'<rect x="{cx}" y="{H - 70 - 120}" width="30" height="120" rx="15" fill="{INK}"/>')
        for k in range(10):
            g.append(f'<rect x="{cx + 2}" y="{H - 70 - 112 + k * 11}" width="26" height="4" rx="2" fill="{PAPER}" opacity="0.45"/>')
    g.append(tower(600, 52, 190, tiers=((40, 20),)))
    g.append(tower(670, 64, 215, antennas=2, xbrace=True))  # tapered with X bracing
    g.append(tower(750, 50, 160))
    g.append(tower(815, 40, 130, crown="dome"))
    g.append(tower(870, 60, 150, tiers=((44, 26),)))
    # elevated train on its structure
    base = H - 70
    g.append(f'<rect x="0" y="{base - 22}" width="{W}" height="5" fill="#5a5a5a"/>')
    for px in range(10, W, 70):
        g.append(f'<rect x="{px}" y="{base - 17}" width="5" height="17" fill="#5a5a5a"/>')
    for k, cx in enumerate(range(140, 420, 58)):
        g.append(f'<rect x="{cx}" y="{base - 40}" width="54" height="18" rx="3" fill="{RED if k == 0 else "#8a8a8a"}"/>')
        g.append(windows(cx + 3, base - 38, 48, 10, 5, 1, fill=PAPER, op=0.8))
    # river and lake
    g.append(f'<rect y="{base}" width="{W}" height="70" fill="{LAKE}"/>')
    for k in range(9):
        y = base + 12 + k * 7
        g.append(f'<path d="M{rng.randint(0, 200)} {y} h{rng.randint(80, 260)}" stroke="#ffffff" stroke-width="2" opacity="0.35" stroke-linecap="round"/>')
    body = "".join(g)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" '
            f'aria-label="Illustration of the Chicago skyline over the river, with an elevated train and the stars of the city flag">{body}</svg>')


def datacenter() -> str:
    W, H = 1200, 300
    g = [f'<rect width="{W}" height="{H}" fill="{PAPER}"/>', f'<rect y="240" width="{W}" height="60" fill="#d9d6cc"/>']
    # data center halls
    for k, x in enumerate((60, 250, 440)):
        g.append(f'<rect x="{x}" y="150" width="170" height="90" fill="#3b4250"/>')
        g.append(f'<rect x="{x}" y="140" width="170" height="12" fill="{INK}"/>')
        for j in range(6):   # cooling units on the roof
            g.append(f'<rect x="{x + 8 + j * 27}" y="124" width="20" height="16" fill="#6b7280"/>'
                     f'<circle cx="{x + 18 + j * 27}" cy="132" r="5" fill="#9ca3af"/>')
        for j in range(8):   # server-light stripes
            g.append(f'<rect x="{x + 12 + j * 20}" y="170" width="10" height="56" fill="#1f2937"/>')
            for z in range(5):
                c = "#4ade80" if (j + z + k) % 3 else "#60a5fa"
                g.append(f'<rect x="{x + 14 + j * 20}" y="{174 + z * 11}" width="6" height="3" fill="{c}"/>')
    # substation
    g.append(f'<rect x="665" y="190" width="90" height="50" fill="none" stroke="#6b7280" stroke-width="3"/>')
    for x in (680, 710, 740):
        g.append(f'<rect x="{x - 8}" y="200" width="16" height="40" fill="#9ca3af"/><rect x="{x - 3}" y="192" width="6" height="10" fill="#6b7280"/>')
    # transmission towers and lines
    towers = [(800, 240), (930, 240), (1060, 240)]
    for x, b in towers:
        g.append(f'<path d="M{x - 22} {b} L{x} {b - 150} L{x + 22} {b} M{x - 14} {b - 60} L{x + 14} {b - 60} M{x - 30} {b - 110} L{x + 30} {b - 110} '
                 f'M{x - 24} {b - 130} L{x + 24} {b - 130} M{x - 17} {b - 20} L{x + 7} {b - 90} M{x + 17} {b - 20} L{x - 7} {b - 90}" stroke="{INK}" stroke-width="3" fill="none"/>')
    pts = [(755, 200)] + [(x, 240 - 110) for x, _ in towers] + [(1200, 140)]
    for dy in (0, 20):
        d = "M" + " ".join(f"{a},{b + dy}" if i == 0 else f"Q{(pts[i-1][0] + a) / 2},{b + dy + 22} {a},{b + dy}" for i, (a, b) in enumerate(pts))
        g.append(f'<path d="{d}" stroke="{INK}" stroke-width="1.6" fill="none"/>')
    # supply: solar, wind, gas on the horizon
    for j in range(6):
        g.append(f'<path d="M{40 + j * 30} 290 l24 0 l-6 -14 l-24 0z" fill="#1d4ed8" opacity="0.8"/>')
    for x in (1110, 1160):
        g.append(f'<rect x="{x - 2}" y="40" width="4" height="90" fill="#d1d5db"/><circle cx="{x}" cy="40" r="4" fill="#d1d5db"/>'
                 f'<path d="M{x} 40 l0 -34 M{x} 40 l30 18 M{x} 40 l-30 18" stroke="#d1d5db" stroke-width="4" stroke-linecap="round"/>')
    g.append(f'<rect x="560" y="120" width="26" height="120" fill="#9ca3af"/><rect x="556" y="116" width="34" height="8" fill="{RED}"/>'
             f'<circle cx="575" cy="96" r="14" fill="#e5e7eb" opacity="0.9"/><circle cx="590" cy="78" r="18" fill="#e5e7eb" opacity="0.7"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" '
            f'aria-label="Illustration of a data center campus with cooling units, a substation, transmission towers, '
            f'and solar, wind and gas generation">{"".join(g)}</svg>')


def pitch() -> str:
    W, H = 1200, 300
    green, line = "#3f8f4f", "#e8f3ea"
    g = [f'<rect width="{W}" height="{H}" fill="{green}"/>']
    for i in range(0, W, 100):
        g.append(f'<rect x="{i}" width="50" height="{H}" fill="#ffffff" opacity="0.05"/>')
    s = f'stroke="{line}" stroke-width="3" fill="none"'
    g.append(f'<rect x="40" y="20" width="{W - 80}" height="{H - 40}" {s}/>')
    g.append(f'<line x1="{W / 2}" y1="20" x2="{W / 2}" y2="{H - 20}" {s}/><circle cx="{W / 2}" cy="{H / 2}" r="52" {s}/>')
    for side in (0, 1):
        x0 = 40 if side == 0 else W - 40
        sg = 1 if side == 0 else -1
        g.append(f'<path d="M{x0} 70 h{sg * 150} v160 h{-sg * 150}" {s}/><path d="M{x0} 115 h{sg * 55} v70 h{-sg * 55}" {s}/>')
        g.append(f'<path d="M{x0 + sg * 150} 115 A60 60 0 0 {1 if side == 0 else 0} {x0 + sg * 150} 185" {s}/>')
    # the ball, with a pentagon pattern
    bx, by = 860, 210
    g.append(f'<ellipse cx="{bx + 6}" cy="{by + 30}" rx="30" ry="7" fill="#000" opacity="0.2"/>'
             f'<circle cx="{bx}" cy="{by}" r="30" fill="#fff" stroke="{INK}" stroke-width="2"/>'
             f'<polygon points="{bx},{by - 11} {bx + 10},{by - 3} {bx + 6},{by + 9} {bx - 6},{by + 9} {bx - 10},{by - 3}" fill="{INK}"/>')
    for a, b in ((bx - 26, by - 12), (bx + 22, by - 16), (bx - 18, by + 22), (bx + 20, by + 20)):
        g.append(f'<circle cx="{a}" cy="{b}" r="6" fill="{INK}"/>')
    # a scatter of forecast dots drifting toward the goal, as a nod to the model
    rng = random.Random(3)
    for k in range(40):
        x = 300 + k * 18 + rng.randint(-8, 8); y = 150 + rng.randint(-70, 70)
        g.append(f'<circle cx="{x}" cy="{y}" r="3.5" fill="#fff" opacity="{0.15 + k / 70:.2f}"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" '
            f'aria-label="Illustration of a soccer pitch from above with a ball">{"".join(g)}</svg>')


def portrait(initials: str, color: str, label: str) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="{label}">'
            f'<rect width="120" height="120" rx="60" fill="{color}"/>'
            f'<circle cx="60" cy="47" r="22" fill="#ffffff" opacity="0.22"/>'
            f'<path d="M22 108 Q60 66 98 108" fill="#ffffff" opacity="0.22"/>'
            f'<text x="60" y="70" text-anchor="middle" font-family="Libre Franklin, Arial, sans-serif" font-weight="800" '
            f'font-size="38" fill="#ffffff">{initials}</text></svg>')


def main():
    IMG.mkdir(parents=True, exist_ok=True)
    (IMG / "candidates").mkdir(exist_ok=True)
    (IMG / "chicago-skyline.svg").write_text(skyline(), encoding="utf-8")
    (IMG / "datacenter.svg").write_text(datacenter(), encoding="utf-8")
    (IMG / "pitch.svg").write_text(pitch(), encoding="utf-8")
    field = json.loads((HERE / "chicago" / "field.json").read_text(encoding="utf-8"))
    rows = []
    for c in field["candidates"]:
        parts = [p for p in c["name"].replace(".", "").split() if len(p) > 1]
        ini = (parts[0][0] + parts[-1][0]).upper()
        f = IMG / "candidates" / f"{c['key']}.svg"
        f.write_text(portrait(ini, SLOT.get(c["key"], "#8a8a8a"), f"Placeholder portrait for {c['name']}"), encoding="utf-8")
        rows.append(f"| `candidates/{c['key']}.svg` | {c['name']} |")
    (IMG / "anthony.svg").write_text(portrait("AO", INK, "Placeholder portrait for Anthony Oliveira"), encoding="utf-8")
    (IMG / "README.md").write_text(
        "# Images\n\nThe illustrations (`chicago-skyline.svg`, `datacenter.svg`, `pitch.svg`) are original, drawn by\n"
        "`python -m portfolio.tools.make_art`.\n\n**Placeholders to replace** with photos you have the rights to use "
        "(a campaign's press photo, an official portrait, or a Wikimedia Commons image whose licence allows it, credited). "
        "Keep the same file name and swap the extension in the pages if you use .jpg or .png; square crops, 240×240 or larger.\n\n"
        "| File | Who |\n|---|---|\n| `anthony.svg` | Anthony Oliveira (your headshot) |\n" + "\n".join(rows) + "\n",
        encoding="utf-8")
    print("wrote", len(list(IMG.rglob("*.svg"))), "svg files")


if __name__ == "__main__":
    main()
